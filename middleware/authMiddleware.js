"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthMiddleware = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const auth_1 = require("../types/auth");
class AuthMiddleware {
    constructor(redis, sessionService, rbacService, auditService) {
        /**
         * Verify JWT token and authenticate user
         */
        this.authenticate = async (req, res, next) => {
            try {
                const authHeader = req.headers.authorization;
                if (!authHeader || !authHeader.startsWith('Bearer ')) {
                    return res.status(401).json({
                        success: false,
                        message: 'Access token required'
                    });
                }
                const token = authHeader.substring(7);
                // Verify JWT token
                const payload = jsonwebtoken_1.default.verify(token, process.env.JWT_ACCESS_SECRET);
                // Check if session is blacklisted
                const isBlacklisted = await this.sessionService.isSessionBlacklisted(payload.sessionId);
                if (isBlacklisted) {
                    await this.auditService.log({
                        userId: payload.userId,
                        action: 'unauthorized_access',
                        resource: 'api',
                        details: { reason: 'blacklisted_session', sessionId: payload.sessionId },
                        ipAddress: this.getClientIP(req),
                        userAgent: req.get('User-Agent') || 'unknown',
                        severity: 'high',
                        status: 'failure'
                    });
                    return res.status(401).json({
                        success: false,
                        message: 'Session has been invalidated'
                    });
                }
                // Get session
                const session = await this.sessionService.getSession(payload.sessionId);
                if (!session || !session.isActive) {
                    await this.auditService.log({
                        userId: payload.userId,
                        action: 'unauthorized_access',
                        resource: 'api',
                        details: { reason: 'invalid_session', sessionId: payload.sessionId },
                        ipAddress: this.getClientIP(req),
                        userAgent: req.get('User-Agent') || 'unknown',
                        severity: 'medium',
                        status: 'failure'
                    });
                    return res.status(401).json({
                        success: false,
                        message: 'Invalid or expired session'
                    });
                }
                // Get user
                const user = await this.findUserById(payload.userId);
                if (!user || !user.isActive) {
                    await this.auditService.log({
                        userId: payload.userId,
                        action: 'unauthorized_access',
                        resource: 'api',
                        details: { reason: 'user_not_found_or_inactive' },
                        ipAddress: this.getClientIP(req),
                        userAgent: req.get('User-Agent') || 'unknown',
                        severity: 'high',
                        status: 'failure'
                    });
                    return res.status(401).json({
                        success: false,
                        message: 'User not found or inactive'
                    });
                }
                // Update session access time
                await this.sessionService.updateSessionAccess(payload.sessionId);
                // Attach user and session to request
                req.user = user;
                req.sessionId = payload.sessionId;
                req.permissions = await this.rbacService.getEffectivePermissions(user);
                next();
            }
            catch (error) {
                if (error instanceof jsonwebtoken_1.default.JsonWebTokenError) {
                    return res.status(401).json({
                        success: false,
                        message: 'Invalid token'
                    });
                }
                if (error instanceof jsonwebtoken_1.default.TokenExpiredError) {
                    return res.status(401).json({
                        success: false,
                        message: 'Token expired'
                    });
                }
                console.error('Authentication error:', error);
                return res.status(500).json({
                    success: false,
                    message: 'Authentication failed'
                });
            }
        };
        /**
         * Optional authentication - doesn't fail if no token provided
         */
        this.optionalAuth = async (req, res, next) => {
            const authHeader = req.headers.authorization;
            if (!authHeader || !authHeader.startsWith('Bearer ')) {
                return next();
            }
            // Use regular authentication if token is provided
            return this.authenticate(req, res, next);
        };
        /**
         * Require specific role
         */
        this.requireRole = (roles) => {
            const requiredRoles = Array.isArray(roles) ? roles : [roles];
            return async (req, res, next) => {
                if (!req.user) {
                    return res.status(401).json({
                        success: false,
                        message: 'Authentication required'
                    });
                }
                if (!requiredRoles.includes(req.user.role)) {
                    await this.auditService.log({
                        userId: req.user.id,
                        action: 'unauthorized_access',
                        resource: 'api',
                        details: {
                            reason: 'insufficient_role',
                            userRole: req.user.role,
                            requiredRoles
                        },
                        ipAddress: this.getClientIP(req),
                        userAgent: req.get('User-Agent') || 'unknown',
                        severity: 'medium',
                        status: 'failure'
                    });
                    return res.status(403).json({
                        success: false,
                        message: 'Insufficient permissions'
                    });
                }
                next();
            };
        };
        /**
         * Require specific permission
         */
        this.requirePermission = (resource, action, conditions) => {
            return async (req, res, next) => {
                if (!req.user) {
                    return res.status(401).json({
                        success: false,
                        message: 'Authentication required'
                    });
                }
                const permissionCheck = {
                    resource,
                    action,
                    conditions: conditions || this.extractConditionsFromRequest(req)
                };
                const hasPermission = await this.rbacService.hasPermission(req.user, permissionCheck, this.getClientIP(req), req.get('User-Agent') || 'unknown');
                if (!hasPermission) {
                    return res.status(403).json({
                        success: false,
                        message: 'Insufficient permissions'
                    });
                }
                next();
            };
        };
        /**
         * Require MFA verification
         */
        this.requireMFA = async (req, res, next) => {
            if (!req.user) {
                return res.status(401).json({
                    success: false,
                    message: 'Authentication required'
                });
            }
            if (!req.user.twoFactorEnabled) {
                return res.status(403).json({
                    success: false,
                    message: 'Multi-factor authentication required'
                });
            }
            // Check if MFA was verified in this session
            const mfaVerified = await this.redis.get(`mfa_verified:${req.sessionId}`);
            if (!mfaVerified) {
                return res.status(403).json({
                    success: false,
                    message: 'MFA verification required for this action'
                });
            }
            next();
        };
        /**
         * Require email verification
         */
        this.requireEmailVerification = async (req, res, next) => {
            if (!req.user) {
                return res.status(401).json({
                    success: false,
                    message: 'Authentication required'
                });
            }
            if (!req.user.isVerified) {
                return res.status(403).json({
                    success: false,
                    message: 'Email verification required'
                });
            }
            next();
        };
        /**
         * Require Aadhaar verification
         */
        this.requireAadhaarVerification = async (req, res, next) => {
            if (!req.user) {
                return res.status(401).json({
                    success: false,
                    message: 'Authentication required'
                });
            }
            if (!req.user.aadhaarVerified) {
                return res.status(403).json({
                    success: false,
                    message: 'Aadhaar verification required'
                });
            }
            next();
        };
        /**
         * Check if user owns the resource
         */
        this.requireOwnership = (userIdParam = 'userId') => {
            return async (req, res, next) => {
                if (!req.user) {
                    return res.status(401).json({
                        success: false,
                        message: 'Authentication required'
                    });
                }
                const resourceUserId = req.params[userIdParam] || req.body[userIdParam];
                if (req.user.id !== resourceUserId &&
                    req.user.role !== auth_1.UserRole.ADMIN &&
                    req.user.role !== auth_1.UserRole.SUPER_ADMIN) {
                    await this.auditService.log({
                        userId: req.user.id,
                        action: 'unauthorized_access',
                        resource: 'api',
                        details: {
                            reason: 'not_owner',
                            resourceUserId,
                            endpoint: req.path
                        },
                        ipAddress: this.getClientIP(req),
                        userAgent: req.get('User-Agent') || 'unknown',
                        severity: 'medium',
                        status: 'failure'
                    });
                    return res.status(403).json({
                        success: false,
                        message: 'Access denied: You can only access your own resources'
                    });
                }
                next();
            };
        };
        /**
         * Rate limiting check
         */
        this.checkRateLimit = (type = 'general') => {
            return async (req, res, next) => {
                const clientIP = this.getClientIP(req);
                const userId = req.user?.id;
                // Create rate limit key
                const key = userId ?
                    `rate_limit:${type}:user:${userId}` :
                    `rate_limit:${type}:ip:${clientIP}`;
                const limit = type === 'sensitive' ? 10 : 100; // requests per minute
                const window = 60; // seconds
                const current = await this.redis.incr(key);
                if (current === 1) {
                    await this.redis.expire(key, window);
                }
                if (current > limit) {
                    await this.auditService.log({
                        userId: userId,
                        action: 'rate_limit_exceeded',
                        resource: 'api',
                        details: {
                            type,
                            limit,
                            current,
                            endpoint: req.path
                        },
                        ipAddress: clientIP,
                        userAgent: req.get('User-Agent') || 'unknown',
                        severity: 'medium',
                        status: 'failure'
                    });
                    return res.status(429).json({
                        success: false,
                        message: 'Rate limit exceeded. Please try again later.',
                        retryAfter: await this.redis.ttl(key)
                    });
                }
                next();
            };
        };
        /**
         * Security headers middleware
         */
        this.securityHeaders = (req, res, next) => {
            // Set security headers
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('X-Frame-Options', 'DENY');
            res.setHeader('X-XSS-Protection', '1; mode=block');
            res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
            res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
            // HSTS header for HTTPS
            if (req.secure) {
                res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
            }
            // CSP header
            res.setHeader('Content-Security-Policy', "default-src 'self'; " +
                "script-src 'self' 'unsafe-inline' https://apis.google.com; " +
                "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
                "font-src 'self' https://fonts.gstatic.com; " +
                "img-src 'self' data: https:; " +
                "connect-src 'self' https://api.gemini.com; " +
                "frame-src 'none';");
            next();
        };
        this.redis = redis;
        this.sessionService = sessionService;
        this.rbacService = rbacService;
        this.auditService = auditService;
    }
    /**
     * Extract conditions from request for permission checking
     */
    extractConditionsFromRequest(req) {
        const conditions = {};
        // Extract user ID from params or body
        if (req.params.userId) {
            conditions.ownerId = req.params.userId;
        }
        if (req.body.userId) {
            conditions.ownerId = req.body.userId;
        }
        // Extract other common conditions
        if (req.params.studentId) {
            conditions.studentId = req.params.studentId;
        }
        return conditions;
    }
    /**
     * Get client IP address
     */
    getClientIP(req) {
        return (req.get('CF-Connecting-IP') ||
            req.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
            req.get('X-Real-IP') ||
            req.connection.remoteAddress ||
            req.socket.remoteAddress ||
            'unknown');
    }
    // Database operation (implement based on your database choice)
    async findUserById(userId) {
        // Implement database query
        throw new Error('Not implemented');
    }
}
exports.AuthMiddleware = AuthMiddleware;
//# sourceMappingURL=authMiddleware.js.map