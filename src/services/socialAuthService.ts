import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { Strategy as FacebookStrategy } from 'passport-facebook';
import { Redis } from 'ioredis';
import crypto from 'crypto';
import { 
  User, 
  SocialLogin, 
  UserRole, 
  AuthResponse, 
  LoginResponse,
  AuthTokens
} from '../types/auth';
import { AuthService } from './authService';
import { AuditService } from './auditService';
import { SessionService } from './sessionService';

export class SocialAuthService {
  private redis: Redis;
  private authService: AuthService;
  private auditService: AuditService;
  private sessionService: SessionService;

  constructor(
    redis: Redis,
    authService: AuthService,
    auditService: AuditService,
    sessionService: SessionService
  ) {
    this.redis = redis;
    this.authService = authService;
    this.auditService = auditService;
    this.sessionService = sessionService;
    this.initializeStrategies();
  }

  /**
   * Initialize Passport strategies
   */
  private initializeStrategies(): void {
    // Google OAuth Strategy
    passport.use(new GoogleStrategy({
      clientID: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      callbackURL: process.env.GOOGLE_CALLBACK_URL || '/auth/google/callback'
    }, async (accessToken, refreshToken, profile, done) => {
      try {
        const result = await this.handleGoogleAuth(profile, accessToken, refreshToken);
        return done(null, result);
      } catch (error) {
        return done(error, null);
      }
    }));

    // Facebook OAuth Strategy
    passport.use(new FacebookStrategy({
      clientID: process.env.FACEBOOK_APP_ID!,
      clientSecret: process.env.FACEBOOK_APP_SECRET!,
      callbackURL: process.env.FACEBOOK_CALLBACK_URL || '/auth/facebook/callback',
      profileFields: ['id', 'emails', 'name', 'picture.type(large)']
    }, async (accessToken, refreshToken, profile, done) => {
      try {
        const result = await this.handleFacebookAuth(profile, accessToken, refreshToken);
        return done(null, result);
      } catch (error) {
        return done(error, null);
      }
    }));

    // Serialize user for session
    passport.serializeUser((user: any, done) => {
      done(null, user.id);
    });

    // Deserialize user from session
    passport.deserializeUser(async (id: string, done) => {
      try {
        const user = await this.findUserById(id);
        done(null, user);
      } catch (error) {
        done(error, null);
      }
    });
  }

  /**
   * Handle Google authentication
   */
  private async handleGoogleAuth(
    profile: any,
    accessToken: string,
    refreshToken?: string
  ): Promise<{ user: User; isNewUser: boolean }> {
    try {
      const email = profile.emails?.[0]?.value;
      if (!email) {
        throw new Error('No email provided by Google');
      }

      // Check if user exists with this email
      let user = await this.findUserByEmail(email);
      let isNewUser = false;

      if (user) {
        // User exists, check if Google login is already linked
        const existingGoogleLogin = user.socialLogins.find(
          login => login.provider === 'google' && login.providerId === profile.id
        );

        if (!existingGoogleLogin) {
          // Link Google account to existing user
          const googleLogin: SocialLogin = {
            provider: 'google',
            providerId: profile.id,
            email,
            createdAt: new Date()
          };

          user.socialLogins.push(googleLogin);
          await this.updateUser(user);
        }
      } else {
        // Create new user
        isNewUser = true;
        user = await this.createUserFromGoogle(profile, email);
      }

      return { user, isNewUser };
    } catch (error) {
      console.error('Google auth error:', error);
      throw error;
    }
  }

  /**
   * Handle Facebook authentication
   */
  private async handleFacebookAuth(
    profile: any,
    accessToken: string,
    refreshToken?: string
  ): Promise<{ user: User; isNewUser: boolean }> {
    try {
      const email = profile.emails?.[0]?.value;
      if (!email) {
        throw new Error('No email provided by Facebook');
      }

      // Check if user exists with this email
      let user = await this.findUserByEmail(email);
      let isNewUser = false;

      if (user) {
        // User exists, check if Facebook login is already linked
        const existingFacebookLogin = user.socialLogins.find(
          login => login.provider === 'facebook' && login.providerId === profile.id
        );

        if (!existingFacebookLogin) {
          // Link Facebook account to existing user
          const facebookLogin: SocialLogin = {
            provider: 'facebook',
            providerId: profile.id,
            email,
            createdAt: new Date()
          };

          user.socialLogins.push(facebookLogin);
          await this.updateUser(user);
        }
      } else {
        // Create new user
        isNewUser = true;
        user = await this.createUserFromFacebook(profile, email);
      }

      return { user, isNewUser };
    } catch (error) {
      console.error('Facebook auth error:', error);
      throw error;
    }
  }

  /**
   * Complete social login process
   */
  async completeSocialLogin(
    userId: string,
    provider: 'google' | 'facebook',
    deviceInfo: any,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<LoginResponse>> {
    try {
      const user = await this.findUserById(userId);
      if (!user) {
        return {
          success: false,
          message: 'User not found'
        };
      }

      // Check if account is active
      if (!user.isActive) {
        await this.auditService.log({
          userId: user.id,
          action: 'social_login',
          resource: 'user',
          details: { 
            provider,
            reason: 'account_inactive'
          },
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

      // Create session
      const session = await this.sessionService.createSession(user.id, deviceInfo, ipAddress, userAgent);
      
      // Generate tokens
      const tokens = await this.generateTokens(user, session.id);

      // Update last login time
      await this.updateLastLogin(user.id);

      await this.auditService.log({
        userId: user.id,
        action: 'social_login',
        resource: 'user',
        details: { 
          provider,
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
        message: 'Social login successful',
        data: {
          user: this.sanitizeUser(user),
          tokens,
          requiresMFA: user.twoFactorEnabled,
          sessionId: session.id
        }
      };
    } catch (error) {
      await this.auditService.log({
        userId,
        action: 'social_login',
        resource: 'user',
        details: { 
          provider,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Social login failed'
      };
    }
  }

  /**
   * Link social account to existing user
   */
  async linkSocialAccount(
    userId: string,
    provider: 'google' | 'facebook',
    providerId: string,
    email: string,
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

      // Check if social account is already linked to another user
      const existingUser = await this.findUserBySocialLogin(provider, providerId);
      if (existingUser && existingUser.id !== userId) {
        return {
          success: false,
          message: `This ${provider} account is already linked to another user`
        };
      }

      // Check if already linked to this user
      const existingLink = user.socialLogins.find(
        login => login.provider === provider && login.providerId === providerId
      );

      if (existingLink) {
        return {
          success: false,
          message: `${provider} account is already linked`
        };
      }

      // Add social login
      const socialLogin: SocialLogin = {
        provider,
        providerId,
        email,
        createdAt: new Date()
      };

      user.socialLogins.push(socialLogin);
      await this.updateUser(user);

      await this.auditService.log({
        userId,
        action: 'social_account_linked',
        resource: 'user',
        details: { 
          provider,
          email
        },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'success'
      });

      return {
        success: true,
        message: `${provider} account linked successfully`
      };
    } catch (error) {
      await this.auditService.log({
        userId,
        action: 'social_account_linked',
        resource: 'user',
        details: { 
          provider,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to link social account'
      };
    }
  }

  /**
   * Unlink social account from user
   */
  async unlinkSocialAccount(
    userId: string,
    provider: 'google' | 'facebook',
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

      // Check if user has a password (can't unlink if it's the only login method)
      if (!user.password && user.socialLogins.length === 1) {
        return {
          success: false,
          message: 'Cannot unlink the only login method. Please set a password first.'
        };
      }

      // Remove social login
      user.socialLogins = user.socialLogins.filter(
        login => login.provider !== provider
      );

      await this.updateUser(user);

      await this.auditService.log({
        userId,
        action: 'social_account_unlinked',
        resource: 'user',
        details: { provider },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'success'
      });

      return {
        success: true,
        message: `${provider} account unlinked successfully`
      };
    } catch (error) {
      await this.auditService.log({
        userId,
        action: 'social_account_unlinked',
        resource: 'user',
        details: { 
          provider,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to unlink social account'
      };
    }
  }

  /**
   * Get user's linked social accounts
   */
  async getLinkedAccounts(userId: string): Promise<AuthResponse<SocialLogin[]>> {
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
        message: 'Linked accounts retrieved successfully',
        data: user.socialLogins
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to retrieve linked accounts'
      };
    }
  }

  /**
   * Create user from Google profile
   */
  private async createUserFromGoogle(profile: any, email: string): Promise<User> {
    const user: User = {
      id: crypto.randomUUID(),
      email,
      phone: '', // Will need to be provided later
      firstName: profile.name?.givenName || '',
      lastName: profile.name?.familyName || '',
      role: UserRole.STUDENT, // Default role
      isVerified: true, // Email is verified by Google
      isActive: true,
      aadhaarVerified: false,
      profilePicture: profile.photos?.[0]?.value,
      preferences: {
        language: 'en',
        notifications: {
          email: true,
          sms: false,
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
      socialLogins: [{
        provider: 'google',
        providerId: profile.id,
        email,
        createdAt: new Date()
      }],
      consentGiven: [] // Will need to be collected
    };

    await this.saveUser(user);
    return user;
  }

  /**
   * Create user from Facebook profile
   */
  private async createUserFromFacebook(profile: any, email: string): Promise<User> {
    const user: User = {
      id: crypto.randomUUID(),
      email,
      phone: '', // Will need to be provided later
      firstName: profile.name?.givenName || '',
      lastName: profile.name?.familyName || '',
      role: UserRole.STUDENT, // Default role
      isVerified: true, // Email is verified by Facebook
      isActive: true,
      aadhaarVerified: false,
      profilePicture: profile.photos?.[0]?.value,
      preferences: {
        language: 'en',
        notifications: {
          email: true,
          sms: false,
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
      socialLogins: [{
        provider: 'facebook',
        providerId: profile.id,
        email,
        createdAt: new Date()
      }],
      consentGiven: [] // Will need to be collected
    };

    await this.saveUser(user);
    return user;
  }

  /**
   * Generate authentication tokens
   */
  private async generateTokens(user: User, sessionId: string): Promise<AuthTokens> {
    // This would use the same token generation logic as AuthService
    // For now, return a placeholder
    return {
      accessToken: 'placeholder_access_token',
      refreshToken: 'placeholder_refresh_token',
      expiresIn: 3600,
      tokenType: 'Bearer'
    };
  }

  /**
   * Remove sensitive data from user object
   */
  private sanitizeUser(user: User): Omit<User, 'password' | 'twoFactorSecret'> {
    const { password, twoFactorSecret, ...sanitizedUser } = user;
    return sanitizedUser;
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

  private async findUserBySocialLogin(provider: string, providerId: string): Promise<User | null> {
    // Implement database query to find user by social login
    throw new Error('Not implemented');
  }

  private async saveUser(user: User): Promise<void> {
    // Implement database save
    throw new Error('Not implemented');
  }

  private async updateUser(user: User): Promise<void> {
    // Implement database update
    throw new Error('Not implemented');
  }

  private async updateLastLogin(userId: string): Promise<void> {
    // Implement database update
    throw new Error('Not implemented');
  }
}
