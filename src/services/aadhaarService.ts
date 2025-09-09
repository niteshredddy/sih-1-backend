import crypto from 'crypto';
import { Redis } from 'ioredis';
import { 
  AadhaarVerificationRequest, 
  AadhaarProvider, 
  AuthResponse, 
  User 
} from '../types/auth';
import { AuditService } from './auditService';

// Mock Aadhaar API Provider (In production, use UIDAI APIs)
class MockAadhaarProvider implements AadhaarProvider {
  private apiUrl: string;
  private apiKey: string;

  constructor() {
    this.apiUrl = process.env.AADHAAR_API_URL || 'https://api.uidai.gov.in';
    this.apiKey = process.env.AADHAAR_API_KEY || 'mock_key';
  }

  async generateOTP(aadhaarNumber: string): Promise<{ transactionId: string; success: boolean }> {
    try {
      // Validate Aadhaar number format
      if (!this.isValidAadhaarNumber(aadhaarNumber)) {
        return { transactionId: '', success: false };
      }

      // In production, make actual API call to UIDAI
      // For demo purposes, we'll simulate the response
      if (process.env.NODE_ENV === 'development') {
        const transactionId = crypto.randomUUID();
        return { transactionId, success: true };
      }

      // Production API call would look like this:
      const response = await fetch(`${this.apiUrl}/generate-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({
          aadhaar_number: aadhaarNumber,
          consent: 'Y'
        })
      });

      const result = await response.json();
      
      return {
        transactionId: result.transaction_id || '',
        success: result.status === 'success'
      };
    } catch (error) {
      console.error('Aadhaar OTP generation failed:', error);
      return { transactionId: '', success: false };
    }
  }

  async verifyOTP(
    aadhaarNumber: string, 
    otp: string, 
    transactionId: string
  ): Promise<{ success: boolean; data?: any }> {
    try {
      // In development, simulate successful verification
      if (process.env.NODE_ENV === 'development') {
        // Mock verification - in real implementation, validate against UIDAI
        const isValidOTP = otp === '123456'; // Mock OTP for testing
        
        if (isValidOTP) {
          return {
            success: true,
            data: {
              name: 'John Doe', // Mock data
              dateOfBirth: '1990-01-01',
              gender: 'M',
              address: {
                street: 'Mock Street',
                city: 'Mock City',
                state: 'Mock State',
                pincode: '123456'
              }
            }
          };
        }
        
        return { success: false };
      }

      // Production API call
      const response = await fetch(`${this.apiUrl}/verify-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({
          aadhaar_number: aadhaarNumber,
          otp,
          transaction_id: transactionId
        })
      });

      const result = await response.json();
      
      return {
        success: result.status === 'success',
        data: result.data
      };
    } catch (error) {
      console.error('Aadhaar OTP verification failed:', error);
      return { success: false };
    }
  }

  private isValidAadhaarNumber(aadhaarNumber: string): boolean {
    // Remove spaces and hyphens
    const cleaned = aadhaarNumber.replace(/[\s-]/g, '');
    
    // Check if it's 12 digits
    if (!/^\d{12}$/.test(cleaned)) {
      return false;
    }

    // Validate using Verhoeff algorithm (simplified check)
    return this.verhoeffCheck(cleaned);
  }

  private verhoeffCheck(aadhaarNumber: string): boolean {
    // Simplified Verhoeff algorithm implementation
    // In production, use a complete implementation
    const d = [
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
      [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
      [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
      [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
      [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
      [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
      [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
      [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
      [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
    ];

    const p = [
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
      [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
      [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
      [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
      [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
      [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
      [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
    ];

    let c = 0;
    const digits = aadhaarNumber.split('').map(Number).reverse();

    for (let i = 0; i < digits.length; i++) {
      c = d[c][p[i % 8][digits[i]]];
    }

    return c === 0;
  }
}

export class AadhaarService {
  private redis: Redis;
  private auditService: AuditService;
  private aadhaarProvider: AadhaarProvider;

  constructor(redis: Redis, auditService: AuditService) {
    this.redis = redis;
    this.auditService = auditService;
    this.aadhaarProvider = new MockAadhaarProvider();
  }

  /**
   * Initiate Aadhaar verification process
   */
  async initiateVerification(
    userId: string,
    aadhaarNumber: string,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<{ transactionId: string }>> {
    try {
      // Validate Aadhaar number format
      if (!this.isValidAadhaarFormat(aadhaarNumber)) {
        await this.auditService.log({
          userId,
          action: 'aadhaar_verification_initiated',
          resource: 'user',
          details: { 
            reason: 'invalid_format',
            aadhaarNumber: this.maskAadhaarNumber(aadhaarNumber)
          },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Invalid Aadhaar number format'
        };
      }

      // Check if Aadhaar is already verified for this user
      const user = await this.findUserById(userId);
      if (!user) {
        return {
          success: false,
          message: 'User not found'
        };
      }

      if (user.aadhaarVerified && user.aadhaarNumber === aadhaarNumber) {
        return {
          success: false,
          message: 'Aadhaar is already verified for this account'
        };
      }

      // Check if this Aadhaar is already linked to another account
      const existingUser = await this.findUserByAadhaar(aadhaarNumber);
      if (existingUser && existingUser.id !== userId) {
        await this.auditService.log({
          userId,
          action: 'aadhaar_verification_initiated',
          resource: 'user',
          details: { 
            reason: 'aadhaar_already_linked',
            aadhaarNumber: this.maskAadhaarNumber(aadhaarNumber)
          },
          ipAddress,
          userAgent,
          severity: 'high',
          status: 'failure'
        });

        return {
          success: false,
          message: 'This Aadhaar number is already linked to another account'
        };
      }

      // Generate OTP through UIDAI
      const otpResult = await this.aadhaarProvider.generateOTP(aadhaarNumber);
      
      if (!otpResult.success) {
        await this.auditService.log({
          userId,
          action: 'aadhaar_verification_initiated',
          resource: 'user',
          details: { 
            reason: 'otp_generation_failed',
            aadhaarNumber: this.maskAadhaarNumber(aadhaarNumber)
          },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Failed to send OTP. Please try again.'
        };
      }

      // Store verification session
      const verificationData = {
        userId,
        aadhaarNumber,
        transactionId: otpResult.transactionId,
        attempts: 0,
        createdAt: Date.now(),
        ipAddress,
        userAgent
      };

      await this.redis.setex(
        `aadhaar_verification:${userId}:${otpResult.transactionId}`,
        600, // 10 minutes
        JSON.stringify(verificationData)
      );

      await this.auditService.log({
        userId,
        action: 'aadhaar_verification_initiated',
        resource: 'user',
        details: { 
          aadhaarNumber: this.maskAadhaarNumber(aadhaarNumber),
          transactionId: otpResult.transactionId
        },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'success'
      });

      return {
        success: true,
        message: 'OTP sent to your registered mobile number',
        data: {
          transactionId: otpResult.transactionId
        }
      };
    } catch (error) {
      await this.auditService.log({
        userId,
        action: 'aadhaar_verification_initiated',
        resource: 'user',
        details: { 
          aadhaarNumber: this.maskAadhaarNumber(aadhaarNumber),
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Verification initiation failed. Please try again.'
      };
    }
  }

  /**
   * Verify Aadhaar OTP and complete verification
   */
  async verifyOTP(
    verificationData: AadhaarVerificationRequest,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<{ verified: boolean; userData?: any }>> {
    try {
      // Get verification session
      const sessionKey = `aadhaar_verification:${verificationData.userId}:${verificationData.transactionId}`;
      const sessionDataStr = await this.redis.get(sessionKey);
      
      if (!sessionDataStr) {
        await this.auditService.log({
          userId: verificationData.userId,
          action: 'aadhaar_verification_completed',
          resource: 'user',
          details: { 
            reason: 'session_expired',
            transactionId: verificationData.transactionId
          },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Verification session expired. Please start over.'
        };
      }

      const sessionData = JSON.parse(sessionDataStr);

      // Check attempt limit
      if (sessionData.attempts >= 3) {
        await this.redis.del(sessionKey);
        
        await this.auditService.log({
          userId: verificationData.userId,
          action: 'aadhaar_verification_completed',
          resource: 'user',
          details: { 
            reason: 'max_attempts_exceeded',
            transactionId: verificationData.transactionId,
            attempts: sessionData.attempts
          },
          ipAddress,
          userAgent,
          severity: 'high',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Maximum verification attempts exceeded. Please start over.'
        };
      }

      // Verify OTP with UIDAI
      const verificationResult = await this.aadhaarProvider.verifyOTP(
        sessionData.aadhaarNumber,
        verificationData.otp,
        verificationData.transactionId
      );

      if (!verificationResult.success) {
        // Increment attempts
        sessionData.attempts++;
        await this.redis.setex(sessionKey, 600, JSON.stringify(sessionData));

        await this.auditService.log({
          userId: verificationData.userId,
          action: 'aadhaar_verification_completed',
          resource: 'user',
          details: { 
            reason: 'invalid_otp',
            transactionId: verificationData.transactionId,
            attempts: sessionData.attempts
          },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: `Invalid OTP. ${3 - sessionData.attempts} attempts remaining.`
        };
      }

      // Update user with Aadhaar verification
      await this.updateUserAadhaarVerification(
        verificationData.userId,
        sessionData.aadhaarNumber,
        verificationResult.data
      );

      // Clean up verification session
      await this.redis.del(sessionKey);

      await this.auditService.log({
        userId: verificationData.userId,
        action: 'aadhaar_verification_completed',
        resource: 'user',
        details: { 
          aadhaarNumber: this.maskAadhaarNumber(sessionData.aadhaarNumber),
          transactionId: verificationData.transactionId,
          verified: true
        },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'success'
      });

      return {
        success: true,
        message: 'Aadhaar verification completed successfully',
        data: {
          verified: true,
          userData: verificationResult.data
        }
      };
    } catch (error) {
      await this.auditService.log({
        userId: verificationData.userId,
        action: 'aadhaar_verification_completed',
        resource: 'user',
        details: { 
          transactionId: verificationData.transactionId,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Verification failed. Please try again.'
      };
    }
  }

  /**
   * Get Aadhaar verification status for a user
   */
  async getVerificationStatus(userId: string): Promise<AuthResponse<{
    verified: boolean;
    aadhaarNumber?: string;
    verifiedAt?: Date;
  }>> {
    try {
      const user = await this.findUserById(userId);
      if (!user) {
        return {
          success: false,
          message: 'User not found'
        };
      }

      return {
        success: true,
        message: 'Verification status retrieved',
        data: {
          verified: user.aadhaarVerified,
          aadhaarNumber: user.aadhaarNumber ? this.maskAadhaarNumber(user.aadhaarNumber) : undefined,
          verifiedAt: user.aadhaarVerified ? user.updatedAt : undefined
        }
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to get verification status'
      };
    }
  }

  /**
   * Revoke Aadhaar verification (admin only)
   */
  async revokeVerification(
    userId: string,
    adminId: string,
    reason: string,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<void>> {
    try {
      const user = await this.findUserById(userId);
      if (!user) {
        return {
          success: false,
          message: 'User not found'
        };
      }

      if (!user.aadhaarVerified) {
        return {
          success: false,
          message: 'User does not have verified Aadhaar'
        };
      }

      // Update user to remove Aadhaar verification
      await this.revokeUserAadhaarVerification(userId);

      await this.auditService.log({
        userId: adminId,
        action: 'aadhaar_verification_revoked',
        resource: 'user',
        resourceId: userId,
        details: { 
          reason,
          revokedAadhaar: this.maskAadhaarNumber(user.aadhaarNumber || '')
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'success'
      });

      return {
        success: true,
        message: 'Aadhaar verification revoked successfully'
      };
    } catch (error) {
      await this.auditService.log({
        userId: adminId,
        action: 'aadhaar_verification_revoked',
        resource: 'user',
        resourceId: userId,
        details: { 
          reason,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to revoke Aadhaar verification'
      };
    }
  }

  /**
   * Validate Aadhaar number format
   */
  private isValidAadhaarFormat(aadhaarNumber: string): boolean {
    // Remove spaces and hyphens
    const cleaned = aadhaarNumber.replace(/[\s-]/g, '');
    
    // Check if it's 12 digits and passes basic validation
    return /^\d{12}$/.test(cleaned) && cleaned !== '000000000000';
  }

  /**
   * Mask Aadhaar number for logging (show only last 4 digits)
   */
  private maskAadhaarNumber(aadhaarNumber: string): string {
    if (!aadhaarNumber || aadhaarNumber.length < 4) {
      return '****';
    }
    
    const cleaned = aadhaarNumber.replace(/[\s-]/g, '');
    return 'XXXX-XXXX-' + cleaned.slice(-4);
  }

  /**
   * Generate verification report for compliance
   */
  async generateVerificationReport(): Promise<{
    totalUsers: number;
    verifiedUsers: number;
    verificationRate: number;
    recentVerifications: Array<{
      userId: string;
      verifiedAt: Date;
      maskedAadhaar: string;
    }>;
  }> {
    try {
      // This would typically query your database
      // For now, return mock data
      return {
        totalUsers: 1000,
        verifiedUsers: 750,
        verificationRate: 75,
        recentVerifications: []
      };
    } catch (error) {
      console.error('Error generating verification report:', error);
      throw new Error('Failed to generate verification report');
    }
  }

  // Database operations (implement based on your database choice)
  private async findUserById(userId: string): Promise<User | null> {
    // Implement database query
    throw new Error('Not implemented');
  }

  private async findUserByAadhaar(aadhaarNumber: string): Promise<User | null> {
    // Implement database query
    throw new Error('Not implemented');
  }

  private async updateUserAadhaarVerification(
    userId: string,
    aadhaarNumber: string,
    userData: any
  ): Promise<void> {
    // Implement database update
    throw new Error('Not implemented');
  }

  private async revokeUserAadhaarVerification(userId: string): Promise<void> {
    // Implement database update
    throw new Error('Not implemented');
  }
}
