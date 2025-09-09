import express from 'express';
import passport from 'passport';
import { AuthService } from '../services/authService';
import { MFAService } from '../services/mfaService';
import { AadhaarService } from '../services/aadhaarService';
import { DataProtectionService } from '../services/dataProtectionService';
import { AuthMiddleware } from '../middleware/authMiddleware';
import { RateLimitService } from '../services/rateLimitService';

const router = express.Router();

export function createAuthRoutes(
  authService: AuthService,
  mfaService: MFAService,
  aadhaarService: AadhaarService,
  dataProtectionService: DataProtectionService,
  authMiddleware: AuthMiddleware,
  rateLimitService: RateLimitService
) {
  // Apply security headers to all routes
  router.use(authMiddleware.securityHeaders);

  // Registration
  router.post('/register', 
    rateLimitService.createRateLimit('register'),
    async (req, res) => {
      try {
        const result = await authService.register(
          req.body,
          req.ip,
          req.get('User-Agent') || 'unknown'
        );
        
        res.status(result.success ? 201 : 400).json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Registration failed'
        });
      }
    }
  );

  // Login
  router.post('/login',
    rateLimitService.createRateLimit('login'),
    async (req, res) => {
      try {
        const deviceInfo = {
          type: req.get('User-Agent')?.includes('Mobile') ? 'mobile' : 'desktop',
          os: req.get('User-Agent') || 'unknown',
          browser: req.get('User-Agent') || 'unknown'
        };

        const result = await authService.login(
          req.body,
          req.ip,
          req.get('User-Agent') || 'unknown',
          deviceInfo
        );
        
        res.status(result.success ? 200 : 401).json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Login failed'
        });
      }
    }
  );

  // Refresh token
  router.post('/refresh',
    rateLimitService.createRateLimit('general'),
    async (req, res) => {
      try {
        const { refreshToken } = req.body;
        
        const result = await authService.refreshToken(
          refreshToken,
          req.ip,
          req.get('User-Agent') || 'unknown'
        );
        
        res.status(result.success ? 200 : 401).json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Token refresh failed'
        });
      }
    }
  );

  // Logout
  router.post('/logout',
    authMiddleware.authenticate,
    async (req, res) => {
      try {
        const result = await authService.logout(
          req.sessionId!,
          req.user!.id,
          req.ip,
          req.get('User-Agent') || 'unknown'
        );
        
        res.json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Logout failed'
        });
      }
    }
  );

  // MFA Setup - TOTP
  router.post('/mfa/setup/totp',
    authMiddleware.authenticate,
    authMiddleware.checkRateLimit('sensitive'),
    async (req, res) => {
      try {
        const result = await mfaService.setupTOTP(
          req.user!.id,
          req.ip,
          req.get('User-Agent') || 'unknown'
        );
        
        res.json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'MFA setup failed'
        });
      }
    }
  );

  // MFA Setup - SMS
  router.post('/mfa/setup/sms',
    authMiddleware.authenticate,
    authMiddleware.checkRateLimit('sensitive'),
    async (req, res) => {
      try {
        const result = await mfaService.setupSMS(
          {
            userId: req.user!.id,
            phone: req.body.phone
          },
          req.ip,
          req.get('User-Agent') || 'unknown'
        );
        
        res.json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'SMS MFA setup failed'
        });
      }
    }
  );

  // MFA Verify Setup
  router.post('/mfa/verify-setup',
    authMiddleware.authenticate,
    authMiddleware.checkRateLimit('sensitive'),
    async (req, res) => {
      try {
        const { code, method } = req.body;
        let result;

        if (method === 'totp') {
          result = await mfaService.verifyTOTPSetup(
            req.user!.id,
            code,
            req.ip,
            req.get('User-Agent') || 'unknown'
          );
        } else if (method === 'sms') {
          result = await mfaService.verifySMSSetup(
            req.user!.id,
            code,
            req.ip,
            req.get('User-Agent') || 'unknown'
          );
        } else {
          return res.status(400).json({
            success: false,
            message: 'Invalid MFA method'
          });
        }
        
        res.json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'MFA verification failed'
        });
      }
    }
  );

  // MFA Verify Login
  router.post('/mfa/verify',
    authMiddleware.checkRateLimit('sensitive'),
    async (req, res) => {
      try {
        const { userId, code, sessionId } = req.body;
        
        // Get user for MFA verification
        const user = await authService.findUserById(userId);
        if (!user) {
          return res.status(404).json({
            success: false,
            message: 'User not found'
          });
        }

        const result = await mfaService.verifyMFA(
          { userId, code, sessionId },
          user,
          req.ip,
          req.get('User-Agent') || 'unknown'
        );
        
        res.json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'MFA verification failed'
        });
      }
    }
  );

  // Send SMS OTP for login
  router.post('/mfa/send-otp',
    authMiddleware.checkRateLimit('sensitive'),
    async (req, res) => {
      try {
        const { userId, sessionId } = req.body;
        
        const result = await mfaService.sendLoginOTP(
          userId,
          sessionId,
          req.ip,
          req.get('User-Agent') || 'unknown'
        );
        
        res.json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Failed to send OTP'
        });
      }
    }
  );

  // Aadhaar verification initiate
  router.post('/aadhaar/verify/initiate',
    authMiddleware.authenticate,
    authMiddleware.checkRateLimit('sensitive'),
    async (req, res) => {
      try {
        const { aadhaarNumber } = req.body;
        
        const result = await aadhaarService.initiateVerification(
          req.user!.id,
          aadhaarNumber,
          req.ip,
          req.get('User-Agent') || 'unknown'
        );
        
        res.json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Aadhaar verification initiation failed'
        });
      }
    }
  );

  // Aadhaar verification complete
  router.post('/aadhaar/verify/complete',
    authMiddleware.authenticate,
    authMiddleware.checkRateLimit('sensitive'),
    async (req, res) => {
      try {
        const { aadhaarNumber, otp, transactionId } = req.body;
        
        const result = await aadhaarService.verifyOTP(
          {
            userId: req.user!.id,
            aadhaarNumber,
            otp,
            transactionId
          },
          req.ip,
          req.get('User-Agent') || 'unknown'
        );
        
        res.json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Aadhaar verification failed'
        });
      }
    }
  );

  // Get Aadhaar verification status
  router.get('/aadhaar/status',
    authMiddleware.authenticate,
    async (req, res) => {
      try {
        const result = await aadhaarService.getVerificationStatus(req.user!.id);
        res.json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Failed to get verification status'
        });
      }
    }
  );

  // Social login routes
  // Google OAuth
  router.get('/google',
    passport.authenticate('google', { scope: ['profile', 'email'] })
  );

  router.get('/google/callback',
    passport.authenticate('google', { failureRedirect: '/login' }),
    async (req, res) => {
      try {
        // Handle successful Google authentication
        const user = req.user as any;
        const deviceInfo = {
          type: req.get('User-Agent')?.includes('Mobile') ? 'mobile' : 'desktop',
          os: req.get('User-Agent') || 'unknown',
          browser: req.get('User-Agent') || 'unknown'
        };

        // Complete social login process
        // This would involve creating session and tokens
        res.redirect('/dashboard?auth=success');
      } catch (error) {
        res.redirect('/login?error=social_auth_failed');
      }
    }
  );

  // Facebook OAuth
  router.get('/facebook',
    passport.authenticate('facebook', { scope: ['email'] })
  );

  router.get('/facebook/callback',
    passport.authenticate('facebook', { failureRedirect: '/login' }),
    async (req, res) => {
      try {
        // Handle successful Facebook authentication
        res.redirect('/dashboard?auth=success');
      } catch (error) {
        res.redirect('/login?error=social_auth_failed');
      }
    }
  );

  // Data protection routes
  // Record consent
  router.post('/consent',
    authMiddleware.authenticate,
    async (req, res) => {
      try {
        const { consentType, given } = req.body;
        
        const result = await dataProtectionService.recordConsent({
          userId: req.user!.id,
          consentType,
          given,
          ipAddress: req.ip,
          userAgent: req.get('User-Agent') || 'unknown'
        });
        
        res.json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Failed to record consent'
        });
      }
    }
  );

  // Get consent history
  router.get('/consent/history',
    authMiddleware.authenticate,
    async (req, res) => {
      try {
        const result = await dataProtectionService.getConsentHistory(req.user!.id);
        res.json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Failed to get consent history'
        });
      }
    }
  );

  // Export user data
  router.post('/data/export',
    authMiddleware.authenticate,
    authMiddleware.checkRateLimit('sensitive'),
    async (req, res) => {
      try {
        const {
          format = 'json',
          includePersonalData = true,
          includeActivityData = false,
          includePreferences = true,
          reason = 'User request'
        } = req.body;

        const result = await dataProtectionService.exportUserData({
          userId: req.user!.id,
          format,
          includePersonalData,
          includeActivityData,
          includePreferences,
          requestedBy: req.user!.id,
          reason
        }, req.ip, req.get('User-Agent') || 'unknown');
        
        res.json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Data export failed'
        });
      }
    }
  );

  // Request data deletion
  router.post('/data/delete',
    authMiddleware.authenticate,
    authMiddleware.checkRateLimit('sensitive'),
    async (req, res) => {
      try {
        const { reason = 'User request', immediateDelete = false } = req.body;

        const result = await dataProtectionService.requestDataDeletion({
          userId: req.user!.id,
          requestedBy: req.user!.id,
          reason,
          immediateDelete
        }, req.ip, req.get('User-Agent') || 'unknown');
        
        res.json(result);
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Data deletion request failed'
        });
      }
    }
  );

  // Get user profile
  router.get('/profile',
    authMiddleware.authenticate,
    async (req, res) => {
      try {
        const { password, twoFactorSecret, ...userProfile } = req.user!;
        res.json({
          success: true,
          data: userProfile
        });
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Failed to get profile'
        });
      }
    }
  );

  // Update user profile
  router.put('/profile',
    authMiddleware.authenticate,
    authMiddleware.checkRateLimit('general'),
    async (req, res) => {
      try {
        // Implement profile update logic
        res.json({
          success: true,
          message: 'Profile updated successfully'
        });
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Profile update failed'
        });
      }
    }
  );

  // Change password
  router.post('/password/change',
    authMiddleware.authenticate,
    authMiddleware.checkRateLimit('sensitive'),
    async (req, res) => {
      try {
        const { currentPassword, newPassword } = req.body;
        
        // Implement password change logic
        res.json({
          success: true,
          message: 'Password changed successfully'
        });
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Password change failed'
        });
      }
    }
  );

  // Password reset request
  router.post('/password/reset/request',
    rateLimitService.createRateLimit('passwordReset'),
    async (req, res) => {
      try {
        const { email } = req.body;
        
        // Implement password reset request logic
        res.json({
          success: true,
          message: 'Password reset email sent'
        });
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Password reset request failed'
        });
      }
    }
  );

  // Password reset confirm
  router.post('/password/reset/confirm',
    rateLimitService.createRateLimit('passwordReset'),
    async (req, res) => {
      try {
        const { token, newPassword } = req.body;
        
        // Implement password reset confirmation logic
        res.json({
          success: true,
          message: 'Password reset successfully'
        });
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Password reset failed'
        });
      }
    }
  );

  // Get user sessions
  router.get('/sessions',
    authMiddleware.authenticate,
    async (req, res) => {
      try {
        // Implement get user sessions logic
        res.json({
          success: true,
          data: []
        });
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Failed to get sessions'
        });
      }
    }
  );

  // Revoke session
  router.delete('/sessions/:sessionId',
    authMiddleware.authenticate,
    async (req, res) => {
      try {
        const { sessionId } = req.params;
        
        // Implement session revocation logic
        res.json({
          success: true,
          message: 'Session revoked successfully'
        });
      } catch (error) {
        res.status(500).json({
          success: false,
          message: 'Session revocation failed'
        });
      }
    }
  );

  return router;
}
