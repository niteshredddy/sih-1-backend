import crypto from 'crypto';
import speakeasy from 'speakeasy';
import QRCode from 'qrcode';
import { Redis } from 'ioredis';
import { 
  MFASetupRequest, 
  MFAVerifyRequest, 
  MFAResponse, 
  AuthResponse, 
  SecurityConfig,
  SMSProvider,
  User
} from '../types/auth';
import { AuditService } from './auditService';

// SMS Provider for Indian carriers
class IndianSMSProvider implements SMSProvider {
  private apiKey: string;
  private apiUrl: string;
  private senderId: string;

  constructor() {
    this.apiKey = process.env.SMS_API_KEY!;
    this.apiUrl = process.env.SMS_API_URL || 'https://api.textlocal.in/send/';
    this.senderId = process.env.SMS_SENDER_ID || 'EDUAPP';
  }

  async sendOTP(phone: string, otp: string): Promise<boolean> {
    try {
      // Format phone number for Indian carriers
      const formattedPhone = this.formatIndianPhoneNumber(phone);
      
      const message = `Your EduApp verification code is: ${otp}. Valid for 10 minutes. Do not share this code with anyone.`;
      
      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          apikey: this.apiKey,
          numbers: formattedPhone,
          message: message,
          sender: this.senderId,
          test: process.env.NODE_ENV === 'development' ? 'true' : 'false'
        })
      });

      const result = await response.json();
      return result.status === 'success';
    } catch (error) {
      console.error('SMS sending failed:', error);
      return false;
    }
  }

  async verifyOTP(phone: string, otp: string, transactionId: string): Promise<boolean> {
    // For SMS OTP, verification is done by comparing with stored OTP
    // This method is used for consistency with other providers
    return true;
  }

  private formatIndianPhoneNumber(phone: string): string {
    // Remove all non-numeric characters
    let cleaned = phone.replace(/\D/g, '');
    
    // Handle different Indian phone number formats
    if (cleaned.startsWith('91') && cleaned.length === 12) {
      return cleaned; // Already in correct format
    } else if (cleaned.length === 10) {
      return '91' + cleaned; // Add country code
    } else if (cleaned.startsWith('0') && cleaned.length === 11) {
      return '91' + cleaned.substring(1); // Remove leading 0 and add country code
    }
    
    return cleaned;
  }
}

export class MFAService {
  private redis: Redis;
  private auditService: AuditService;
  private config: SecurityConfig;
  private smsProvider: SMSProvider;

  constructor(
    redis: Redis,
    auditService: AuditService,
    config: SecurityConfig
  ) {
    this.redis = redis;
    this.auditService = auditService;
    this.config = config;
    this.smsProvider = new IndianSMSProvider();
  }

  /**
   * Setup TOTP-based MFA for a user
   */
  async setupTOTP(
    userId: string,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<{ qrCode: string; secret: string; backupCodes: string[] }>> {
    try {
      // Generate secret
      const secret = speakeasy.generateSecret({
        name: `EduApp (${userId})`,
        issuer: 'EduApp',
        length: 32
      });

      // Generate QR code
      const qrCodeUrl = speakeasy.otpauthURL({
        secret: secret.ascii,
        label: `EduApp (${userId})`,
        issuer: 'EduApp',
        algorithm: 'sha1',
        digits: 6,
        period: 30
      });

      const qrCode = await QRCode.toDataURL(qrCodeUrl);

      // Generate backup codes
      const backupCodes = this.generateBackupCodes();

      // Store secret temporarily (user needs to verify before it's saved permanently)
      await this.redis.setex(
        `mfa_setup:${userId}`,
        600, // 10 minutes
        JSON.stringify({
          secret: secret.base32,
          backupCodes,
          timestamp: Date.now()
        })
      );

      await this.auditService.log({
        userId,
        action: 'mfa_setup_initiated',
        resource: 'user',
        details: { method: 'totp' },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'success'
      });

      return {
        success: true,
        message: 'TOTP setup initiated',
        data: {
          qrCode,
          secret: secret.base32,
          backupCodes
        }
      };
    } catch (error) {
      await this.auditService.log({
        userId,
        action: 'mfa_setup_initiated',
        resource: 'user',
        details: { 
          method: 'totp',
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to setup TOTP'
      };
    }
  }

  /**
   * Setup SMS-based MFA for a user
   */
  async setupSMS(
    setupData: MFASetupRequest,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<{ phone: string }>> {
    try {
      // Validate phone number format
      if (!this.isValidIndianPhoneNumber(setupData.phone)) {
        return {
          success: false,
          message: 'Invalid Indian phone number format'
        };
      }

      // Generate and send OTP
      const otp = this.generateOTP();
      const success = await this.smsProvider.sendOTP(setupData.phone, otp);

      if (!success) {
        await this.auditService.log({
          userId: setupData.userId,
          action: 'mfa_setup_initiated',
          resource: 'user',
          details: { 
            method: 'sms',
            phone: setupData.phone,
            error: 'sms_send_failed'
          },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Failed to send SMS. Please try again.'
        };
      }

      // Store OTP for verification
      await this.redis.setex(
        `mfa_sms_setup:${setupData.userId}`,
        600, // 10 minutes
        JSON.stringify({
          phone: setupData.phone,
          otp,
          attempts: 0,
          timestamp: Date.now()
        })
      );

      await this.auditService.log({
        userId: setupData.userId,
        action: 'mfa_setup_initiated',
        resource: 'user',
        details: { 
          method: 'sms',
          phone: setupData.phone
        },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'success'
      });

      return {
        success: true,
        message: 'SMS sent successfully',
        data: {
          phone: setupData.phone
        }
      };
    } catch (error) {
      await this.auditService.log({
        userId: setupData.userId,
        action: 'mfa_setup_initiated',
        resource: 'user',
        details: { 
          method: 'sms',
          phone: setupData.phone,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to setup SMS MFA'
      };
    }
  }

  /**
   * Verify TOTP code during setup
   */
  async verifyTOTPSetup(
    userId: string,
    code: string,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<{ backupCodes: string[] }>> {
    try {
      // Get setup data
      const setupData = await this.redis.get(`mfa_setup:${userId}`);
      if (!setupData) {
        return {
          success: false,
          message: 'Setup session expired. Please start over.'
        };
      }

      const { secret, backupCodes } = JSON.parse(setupData);

      // Verify TOTP code
      const verified = speakeasy.totp.verify({
        secret,
        encoding: 'base32',
        token: code,
        window: 2 // Allow 2 time steps tolerance
      });

      if (!verified) {
        await this.auditService.log({
          userId,
          action: 'mfa_setup_verify',
          resource: 'user',
          details: { 
            method: 'totp',
            reason: 'invalid_code'
          },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Invalid verification code'
        };
      }

      // Save MFA settings to user (implement based on your database)
      await this.saveMFASettings(userId, {
        method: 'totp',
        secret,
        backupCodes,
        enabled: true
      });

      // Clean up setup session
      await this.redis.del(`mfa_setup:${userId}`);

      await this.auditService.log({
        userId,
        action: 'mfa_setup_completed',
        resource: 'user',
        details: { method: 'totp' },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'success'
      });

      return {
        success: true,
        message: 'TOTP MFA enabled successfully',
        data: { backupCodes }
      };
    } catch (error) {
      await this.auditService.log({
        userId,
        action: 'mfa_setup_verify',
        resource: 'user',
        details: { 
          method: 'totp',
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to verify TOTP setup'
      };
    }
  }

  /**
   * Verify SMS code during setup
   */
  async verifySMSSetup(
    userId: string,
    code: string,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<void>> {
    try {
      // Get setup data
      const setupDataStr = await this.redis.get(`mfa_sms_setup:${userId}`);
      if (!setupDataStr) {
        return {
          success: false,
          message: 'Setup session expired. Please start over.'
        };
      }

      const setupData = JSON.parse(setupDataStr);

      // Check attempts
      if (setupData.attempts >= this.config.mfa.maxAttempts) {
        await this.redis.del(`mfa_sms_setup:${userId}`);
        
        await this.auditService.log({
          userId,
          action: 'mfa_setup_verify',
          resource: 'user',
          details: { 
            method: 'sms',
            reason: 'max_attempts_exceeded'
          },
          ipAddress,
          userAgent,
          severity: 'high',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Maximum attempts exceeded. Please start over.'
        };
      }

      // Verify OTP
      if (setupData.otp !== code) {
        setupData.attempts++;
        await this.redis.setex(
          `mfa_sms_setup:${userId}`,
          600,
          JSON.stringify(setupData)
        );

        await this.auditService.log({
          userId,
          action: 'mfa_setup_verify',
          resource: 'user',
          details: { 
            method: 'sms',
            reason: 'invalid_code',
            attempts: setupData.attempts
          },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: `Invalid verification code. ${this.config.mfa.maxAttempts - setupData.attempts} attempts remaining.`
        };
      }

      // Save MFA settings
      await this.saveMFASettings(userId, {
        method: 'sms',
        phone: setupData.phone,
        enabled: true
      });

      // Clean up setup session
      await this.redis.del(`mfa_sms_setup:${userId}`);

      await this.auditService.log({
        userId,
        action: 'mfa_setup_completed',
        resource: 'user',
        details: { 
          method: 'sms',
          phone: setupData.phone
        },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'success'
      });

      return {
        success: true,
        message: 'SMS MFA enabled successfully'
      };
    } catch (error) {
      await this.auditService.log({
        userId,
        action: 'mfa_setup_verify',
        resource: 'user',
        details: { 
          method: 'sms',
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to verify SMS setup'
      };
    }
  }

  /**
   * Verify MFA during login
   */
  async verifyMFA(
    verifyData: MFAVerifyRequest,
    user: User,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<void>> {
    try {
      // Check if user has MFA enabled
      if (!user.twoFactorEnabled) {
        return {
          success: false,
          message: 'MFA is not enabled for this user'
        };
      }

      // Get MFA settings
      const mfaSettings = await this.getMFASettings(user.id);
      if (!mfaSettings) {
        return {
          success: false,
          message: 'MFA settings not found'
        };
      }

      let verified = false;

      if (mfaSettings.method === 'totp') {
        // Verify TOTP
        verified = speakeasy.totp.verify({
          secret: mfaSettings.secret,
          encoding: 'base32',
          token: verifyData.code,
          window: 2
        });

        // If TOTP fails, check backup codes
        if (!verified && mfaSettings.backupCodes) {
          const codeIndex = mfaSettings.backupCodes.indexOf(verifyData.code);
          if (codeIndex !== -1) {
            verified = true;
            // Remove used backup code
            mfaSettings.backupCodes.splice(codeIndex, 1);
            await this.saveMFASettings(user.id, mfaSettings);
          }
        }
      } else if (mfaSettings.method === 'sms') {
        // Get stored OTP
        const otpData = await this.redis.get(`mfa_login:${user.id}:${verifyData.sessionId}`);
        if (!otpData) {
          return {
            success: false,
            message: 'OTP expired. Please request a new one.'
          };
        }

        const { otp, attempts } = JSON.parse(otpData);

        if (attempts >= this.config.mfa.maxAttempts) {
          await this.redis.del(`mfa_login:${user.id}:${verifyData.sessionId}`);
          return {
            success: false,
            message: 'Maximum attempts exceeded'
          };
        }

        verified = otp === verifyData.code;

        if (!verified) {
          // Increment attempts
          await this.redis.setex(
            `mfa_login:${user.id}:${verifyData.sessionId}`,
            this.config.mfa.codeExpiry,
            JSON.stringify({ otp, attempts: attempts + 1 })
          );
        } else {
          // Clean up OTP
          await this.redis.del(`mfa_login:${user.id}:${verifyData.sessionId}`);
        }
      }

      if (!verified) {
        await this.auditService.log({
          userId: user.id,
          action: 'mfa_verify',
          resource: 'user',
          details: { 
            method: mfaSettings.method,
            sessionId: verifyData.sessionId,
            reason: 'invalid_code'
          },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Invalid verification code'
        };
      }

      await this.auditService.log({
        userId: user.id,
        action: 'mfa_verify',
        resource: 'user',
        details: { 
          method: mfaSettings.method,
          sessionId: verifyData.sessionId
        },
        ipAddress,
        userAgent,
        severity: 'low',
        status: 'success'
      });

      return {
        success: true,
        message: 'MFA verification successful'
      };
    } catch (error) {
      await this.auditService.log({
        userId: user.id,
        action: 'mfa_verify',
        resource: 'user',
        details: { 
          sessionId: verifyData.sessionId,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'MFA verification failed'
      };
    }
  }

  /**
   * Send SMS OTP for login
   */
  async sendLoginOTP(
    userId: string,
    sessionId: string,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<void>> {
    try {
      const mfaSettings = await this.getMFASettings(userId);
      if (!mfaSettings || mfaSettings.method !== 'sms') {
        return {
          success: false,
          message: 'SMS MFA not configured'
        };
      }

      const otp = this.generateOTP();
      const success = await this.smsProvider.sendOTP(mfaSettings.phone, otp);

      if (!success) {
        return {
          success: false,
          message: 'Failed to send SMS'
        };
      }

      // Store OTP for verification
      await this.redis.setex(
        `mfa_login:${userId}:${sessionId}`,
        this.config.mfa.codeExpiry,
        JSON.stringify({
          otp,
          attempts: 0,
          timestamp: Date.now()
        })
      );

      await this.auditService.log({
        userId,
        action: 'mfa_otp_sent',
        resource: 'user',
        details: { 
          sessionId,
          phone: mfaSettings.phone
        },
        ipAddress,
        userAgent,
        severity: 'low',
        status: 'success'
      });

      return {
        success: true,
        message: 'OTP sent successfully'
      };
    } catch (error) {
      await this.auditService.log({
        userId,
        action: 'mfa_otp_sent',
        resource: 'user',
        details: { 
          sessionId,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to send OTP'
      };
    }
  }

  /**
   * Disable MFA for a user
   */
  async disableMFA(
    userId: string,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<void>> {
    try {
      await this.saveMFASettings(userId, {
        enabled: false,
        method: null,
        secret: null,
        phone: null,
        backupCodes: null
      });

      await this.auditService.log({
        userId,
        action: 'mfa_disabled',
        resource: 'user',
        details: {},
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'success'
      });

      return {
        success: true,
        message: 'MFA disabled successfully'
      };
    } catch (error) {
      await this.auditService.log({
        userId,
        action: 'mfa_disabled',
        resource: 'user',
        details: { 
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to disable MFA'
      };
    }
  }

  /**
   * Generate backup codes
   */
  private generateBackupCodes(): string[] {
    const codes: string[] = [];
    for (let i = 0; i < 10; i++) {
      codes.push(crypto.randomBytes(4).toString('hex').toUpperCase());
    }
    return codes;
  }

  /**
   * Generate OTP
   */
  private generateOTP(): string {
    return crypto.randomInt(100000, 999999).toString();
  }

  /**
   * Validate Indian phone number
   */
  private isValidIndianPhoneNumber(phone: string): boolean {
    const cleaned = phone.replace(/\D/g, '');
    
    // Check various Indian phone number formats
    const patterns = [
      /^91[6-9]\d{9}$/, // +91 followed by 10-digit mobile
      /^[6-9]\d{9}$/, // 10-digit mobile without country code
      /^0[6-9]\d{9}$/ // 10-digit mobile with leading 0
    ];

    return patterns.some(pattern => pattern.test(cleaned));
  }

  // Database operations (implement based on your database choice)
  private async saveMFASettings(userId: string, settings: any): Promise<void> {
    // Implement database save for MFA settings
    throw new Error('Not implemented');
  }

  private async getMFASettings(userId: string): Promise<any> {
    // Implement database query for MFA settings
    throw new Error('Not implemented');
  }
}
