import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { Redis } from 'ioredis';
import { 
  User, 
  AuthTokens, 
  JWTPayload, 
  RefreshTokenPayload, 
  LoginRequest, 
  RegisterRequest,
  LoginResponse,
  AuthResponse,
  Session,
  UserRole,
  SecurityConfig
} from '../types/auth';
import { AuditService } from './auditService';
import { SessionService } from './sessionService';
import { ValidationService } from './validationService';

export class AuthService {
  private redis: Redis;
  private auditService: AuditService;
  private sessionService: SessionService;
  private validationService: ValidationService;
  private config: SecurityConfig;

  constructor(
    redis: Redis,
    auditService: AuditService,
    sessionService: SessionService,
    validationService: ValidationService,
    config: SecurityConfig
  ) {
    this.redis = redis;
    this.auditService = auditService;
    this.sessionService = sessionService;
    this.validationService = validationService;
    this.config = config;
  }

  /**
   * Register a new user with comprehensive validation
   */
  async register(
    registerData: RegisterRequest,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<{ user: Omit<User, 'password'>; requiresVerification: boolean }>> {
    try {
      // Validate input data
      const validation = await this.validationService.validateRegistration(registerData);
      if (!validation.isValid) {
        await this.auditService.log({
          action: 'register',
          resource: 'user',
          details: { email: registerData.email, errors: validation.errors },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Validation failed',
          errors: validation.errors
        };
      }

      // Check if user already exists
      const existingUser = await this.findUserByEmail(registerData.email);
      if (existingUser) {
        await this.auditService.log({
          action: 'register',
          resource: 'user',
          details: { email: registerData.email, reason: 'email_exists' },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: 'User with this email already exists'
        };
      }

      // Hash password
      const hashedPassword = await this.hashPassword(registerData.password);

      // Create user
      const newUser: User = {
        id: crypto.randomUUID(),
        email: registerData.email,
        phone: registerData.phone,
        password: hashedPassword,
        firstName: registerData.firstName,
        lastName: registerData.lastName,
        role: registerData.role,
        isVerified: false,
        isActive: true,
        aadhaarVerified: false,
        preferences: {
          language: 'en',
          notifications: {
            email: true,
            sms: true,
            push: true,
            marketing: false
          },
          privacy: {
            profileVisibility: 'private',
            dataSharing: false,
            analytics: true
          }
        },
        createdAt: new Date(),
        updatedAt: new Date(),
        failedLoginAttempts: 0,
        twoFactorEnabled: false,
        socialLogins: [],
        consentGiven: registerData.consentGiven,
        dateOfBirth: registerData.dateOfBirth
      };

      // Save user to database (implement based on your DB choice)
      await this.saveUser(newUser);

      // Generate email verification token
      const verificationToken = await this.generateEmailVerificationToken(newUser.id);
      
      // Send verification email (implement email service)
      await this.sendVerificationEmail(newUser.email, verificationToken);

      await this.auditService.log({
        userId: newUser.id,
        action: 'register',
        resource: 'user',
        details: { 
          email: newUser.email, 
          role: newUser.role,
          phone: newUser.phone 
        },
        ipAddress,
        userAgent,
        severity: 'low',
        status: 'success'
      });

      const { password, twoFactorSecret, ...userWithoutSensitive } = newUser;

      return {
        success: true,
        message: 'User registered successfully. Please verify your email.',
        data: {
          user: userWithoutSensitive,
          requiresVerification: true
        }
      };

    } catch (error) {
      await this.auditService.log({
        action: 'register',
        resource: 'user',
        details: { 
          email: registerData.email, 
          error: error instanceof Error ? error.message : 'Unknown error' 
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Registration failed. Please try again.'
      };
    }
  }

  /**
   * Login user with comprehensive security checks
   */
  async login(
    loginData: LoginRequest,
    ipAddress: string,
    userAgent: string,
    deviceInfo: any
  ): Promise<AuthResponse<LoginResponse>> {
    try {
      // Validate input
      const validation = await this.validationService.validateLogin(loginData);
      if (!validation.isValid) {
        return {
          success: false,
          message: 'Invalid input',
          errors: validation.errors
        };
      }

      // Find user
      const user = await this.findUserByEmail(loginData.email);
      if (!user) {
        await this.auditService.log({
          action: 'login',
          resource: 'user',
          details: { email: loginData.email, reason: 'user_not_found' },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Invalid credentials'
        };
      }

      // Check if account is locked
      if (user.lockedUntil && user.lockedUntil > new Date()) {
        await this.auditService.log({
          userId: user.id,
          action: 'login',
          resource: 'user',
          details: { email: loginData.email, reason: 'account_locked' },
          ipAddress,
          userAgent,
          severity: 'high',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Account is temporarily locked. Please try again later.'
        };
      }

      // Check if account is active
      if (!user.isActive) {
        await this.auditService.log({
          userId: user.id,
          action: 'login',
          resource: 'user',
          details: { email: loginData.email, reason: 'account_inactive' },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Account is deactivated. Please contact support.'
        };
      }

      // Verify password
      const isPasswordValid = await this.verifyPassword(loginData.password, user.password!);
      if (!isPasswordValid) {
        // Increment failed login attempts
        await this.incrementFailedLoginAttempts(user.id);
        
        await this.auditService.log({
          userId: user.id,
          action: 'login',
          resource: 'user',
          details: { 
            email: loginData.email, 
            reason: 'invalid_password',
            failedAttempts: user.failedLoginAttempts + 1
          },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Invalid credentials'
        };
      }

      // Reset failed login attempts on successful password verification
      if (user.failedLoginAttempts > 0) {
        await this.resetFailedLoginAttempts(user.id);
      }

      // Check if MFA is required
      if (user.twoFactorEnabled) {
        // Generate temporary session for MFA
        const mfaSession = await this.createMFASession(user.id, ipAddress, userAgent);
        
        await this.auditService.log({
          userId: user.id,
          action: 'login',
          resource: 'user',
          details: { 
            email: loginData.email, 
            stage: 'mfa_required',
            sessionId: mfaSession.id
          },
          ipAddress,
          userAgent,
          severity: 'low',
          status: 'success'
        });

        return {
          success: true,
          message: 'MFA verification required',
          data: {
            user: this.sanitizeUser(user),
            tokens: {} as AuthTokens, // Empty tokens until MFA is completed
            requiresMFA: true,
            sessionId: mfaSession.id
          }
        };
      }

      // Create full session and generate tokens
      const session = await this.sessionService.createSession(user.id, deviceInfo, ipAddress, userAgent);
      const tokens = await this.generateTokens(user, session.id);

      // Update last login time
      await this.updateLastLogin(user.id);

      await this.auditService.log({
        userId: user.id,
        action: 'login',
        resource: 'user',
        details: { 
          email: loginData.email,
          sessionId: session.id,
          deviceInfo
        },
        ipAddress,
        userAgent,
        severity: 'low',
        status: 'success'
      });

      return {
        success: true,
        message: 'Login successful',
        data: {
          user: this.sanitizeUser(user),
          tokens,
          requiresMFA: false,
          sessionId: session.id
        }
      };

    } catch (error) {
      await this.auditService.log({
        action: 'login',
        resource: 'user',
        details: { 
          email: loginData.email, 
          error: error instanceof Error ? error.message : 'Unknown error' 
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Login failed. Please try again.'
      };
    }
  }

  /**
   * Refresh access token using refresh token
   */
  async refreshToken(
    refreshToken: string,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<AuthTokens>> {
    try {
      // Verify refresh token
      const payload = jwt.verify(
        refreshToken,
        process.env.JWT_REFRESH_SECRET!,
        {
          issuer: this.config.jwt.issuer,
          audience: this.config.jwt.audience
        }
      ) as RefreshTokenPayload;

      // Check if session exists and is active
      const session = await this.sessionService.getSession(payload.sessionId);
      if (!session || !session.isActive) {
        await this.auditService.log({
          userId: payload.userId,
          action: 'token_refresh',
          resource: 'session',
          details: { 
            sessionId: payload.sessionId,
            reason: 'invalid_session'
          },
          ipAddress,
          userAgent,
          severity: 'medium',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Invalid session'
        };
      }

      // Check token version
      if (payload.tokenVersion !== session.refreshTokenVersion) {
        await this.auditService.log({
          userId: payload.userId,
          action: 'token_refresh',
          resource: 'session',
          details: { 
            sessionId: payload.sessionId,
            reason: 'token_version_mismatch'
          },
          ipAddress,
          userAgent,
          severity: 'high',
          status: 'failure'
        });

        return {
          success: false,
          message: 'Invalid token'
        };
      }

      // Get user
      const user = await this.findUserById(payload.userId);
      if (!user || !user.isActive) {
        return {
          success: false,
          message: 'User not found or inactive'
        };
      }

      // Generate new tokens
      const tokens = await this.generateTokens(user, session.id);

      // Update session last accessed time
      await this.sessionService.updateSessionAccess(session.id);

      await this.auditService.log({
        userId: user.id,
        action: 'token_refresh',
        resource: 'session',
        details: { sessionId: session.id },
        ipAddress,
        userAgent,
        severity: 'low',
        status: 'success'
      });

      return {
        success: true,
        message: 'Token refreshed successfully',
        data: tokens
      };

    } catch (error) {
      await this.auditService.log({
        action: 'token_refresh',
        resource: 'session',
        details: { 
          error: error instanceof Error ? error.message : 'Unknown error' 
        },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'error'
      });

      return {
        success: false,
        message: 'Token refresh failed'
      };
    }
  }

  /**
   * Logout user and invalidate session
   */
  async logout(
    sessionId: string,
    userId: string,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<void>> {
    try {
      // Invalidate session
      await this.sessionService.invalidateSession(sessionId);

      // Add to token blacklist
      await this.addToTokenBlacklist(sessionId);

      await this.auditService.log({
        userId,
        action: 'logout',
        resource: 'session',
        details: { sessionId },
        ipAddress,
        userAgent,
        severity: 'low',
        status: 'success'
      });

      return {
        success: true,
        message: 'Logout successful'
      };

    } catch (error) {
      await this.auditService.log({
        userId,
        action: 'logout',
        resource: 'session',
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
        message: 'Logout failed'
      };
    }
  }

  /**
   * Generate JWT access and refresh tokens
   */
  private async generateTokens(user: User, sessionId: string): Promise<AuthTokens> {
    const now = Math.floor(Date.now() / 1000);
    const accessTokenExpiry = now + this.parseExpiry(this.config.jwt.accessTokenExpiry);
    const refreshTokenExpiry = now + this.parseExpiry(this.config.jwt.refreshTokenExpiry);

    const accessTokenPayload: JWTPayload = {
      userId: user.id,
      email: user.email,
      role: user.role,
      sessionId,
      iat: now,
      exp: accessTokenExpiry,
      iss: this.config.jwt.issuer,
      aud: this.config.jwt.audience
    };

    const refreshTokenPayload: RefreshTokenPayload = {
      userId: user.id,
      sessionId,
      tokenVersion: await this.getTokenVersion(sessionId),
      iat: now,
      exp: refreshTokenExpiry
    };

    const accessToken = jwt.sign(
      accessTokenPayload,
      process.env.JWT_ACCESS_SECRET!,
      { algorithm: this.config.jwt.algorithm as jwt.Algorithm }
    );

    const refreshToken = jwt.sign(
      refreshTokenPayload,
      process.env.JWT_REFRESH_SECRET!,
      { algorithm: this.config.jwt.algorithm as jwt.Algorithm }
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: accessTokenExpiry - now,
      tokenType: 'Bearer'
    };
  }

  /**
   * Hash password using bcrypt
   */
  private async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, this.config.bcrypt.saltRounds);
  }

  /**
   * Verify password against hash
   */
  private async verifyPassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  /**
   * Remove sensitive data from user object
   */
  private sanitizeUser(user: User): Omit<User, 'password' | 'twoFactorSecret'> {
    const { password, twoFactorSecret, ...sanitizedUser } = user;
    return sanitizedUser;
  }

  /**
   * Parse expiry string to seconds
   */
  private parseExpiry(expiry: string): number {
    const unit = expiry.slice(-1);
    const value = parseInt(expiry.slice(0, -1));
    
    switch (unit) {
      case 's': return value;
      case 'm': return value * 60;
      case 'h': return value * 3600;
      case 'd': return value * 86400;
      default: return value;
    }
  }

  // Database operations (implement based on your database choice)
  private async findUserByEmail(email: string): Promise<User | null> {
    // Implement database query
    throw new Error('Not implemented');
  }

  private async findUserById(id: string): Promise<User | null> {
    // Implement database query
    throw new Error('Not implemented');
  }

  private async saveUser(user: User): Promise<void> {
    // Implement database save
    throw new Error('Not implemented');
  }

  private async incrementFailedLoginAttempts(userId: string): Promise<void> {
    // Implement database update
    throw new Error('Not implemented');
  }

  private async resetFailedLoginAttempts(userId: string): Promise<void> {
    // Implement database update
    throw new Error('Not implemented');
  }

  private async updateLastLogin(userId: string): Promise<void> {
    // Implement database update
    throw new Error('Not implemented');
  }

  private async createMFASession(userId: string, ipAddress: string, userAgent: string): Promise<Session> {
    // Implement MFA session creation
    throw new Error('Not implemented');
  }

  private async generateEmailVerificationToken(userId: string): Promise<string> {
    // Implement email verification token generation
    throw new Error('Not implemented');
  }

  private async sendVerificationEmail(email: string, token: string): Promise<void> {
    // Implement email sending
    throw new Error('Not implemented');
  }

  private async addToTokenBlacklist(sessionId: string): Promise<void> {
    // Add session to Redis blacklist
    await this.redis.setex(`blacklist:${sessionId}`, 86400, 'true');
  }

  private async getTokenVersion(sessionId: string): Promise<number> {
    // Get token version from session
    const session = await this.sessionService.getSession(sessionId);
    return session?.refreshTokenVersion || 1;
  }
}
