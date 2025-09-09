"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createDynamicRateLimit = exports.passwordResetRateLimit = exports.loginRateLimit = exports.adminRateLimit = exports.exportRateLimit = exports.bulkOperationRateLimit = exports.searchRateLimit = exports.strictRateLimit = exports.generalRateLimit = exports.createRateLimiter = void 0;
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const rate_limit_redis_1 = __importDefault(require("rate-limit-redis"));
const ioredis_1 = __importDefault(require("ioredis"));
const errorHandler_1 = require("./errorHandler");
// Redis client for rate limiting
const redis = new ioredis_1.default(process.env.REDIS_URL || 'redis://localhost:6379');
// Rate limit configurations
const createRateLimiter = (options) => {
    return (0, express_rate_limit_1.default)({
        store: new rate_limit_redis_1.default({
            sendCommand: (...args) => redis.call(...args),
        }),
        windowMs: options.windowMs,
        max: options.max,
        message: {
            error: {
                code: 'RATE_LIMIT_EXCEEDED',
                message: options.message || 'Too many requests, please try again later',
                retryAfter: Math.ceil(options.windowMs / 1000)
            }
        },
        keyGenerator: options.keyGenerator || ((req) => {
            return `${req.ip}:${req.path}`;
        }),
        skipSuccessfulRequests: options.skipSuccessfulRequests || false,
        skipFailedRequests: options.skipFailedRequests || false,
        standardHeaders: true,
        legacyHeaders: false,
        handler: (req, res) => {
            throw new errorHandler_1.RateLimitError(options.message);
        }
    });
};
exports.createRateLimiter = createRateLimiter;
// General API rate limiter
exports.generalRateLimit = (0, exports.createRateLimiter)({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // 100 requests per 15 minutes
    message: 'Too many requests from this IP, please try again later'
});
// Strict rate limiter for sensitive operations
exports.strictRateLimit = (0, exports.createRateLimiter)({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10, // 10 requests per 15 minutes
    message: 'Too many requests for this operation, please try again later'
});
// Search rate limiter
exports.searchRateLimit = (0, exports.createRateLimiter)({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 30, // 30 searches per minute
    message: 'Too many search requests, please try again later',
    keyGenerator: (req) => {
        const userId = req.user?.id;
        return userId ? `user:${userId}:search` : `ip:${req.ip}:search`;
    }
});
// Bulk operations rate limiter
exports.bulkOperationRateLimit = (0, exports.createRateLimiter)({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 5, // 5 bulk operations per hour
    message: 'Too many bulk operations, please try again later',
    keyGenerator: (req) => {
        const userId = req.user?.id;
        return userId ? `user:${userId}:bulk` : `ip:${req.ip}:bulk`;
    }
});
// Export rate limiter
exports.exportRateLimit = (0, exports.createRateLimiter)({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 3, // 3 exports per hour
    message: 'Too many export requests, please try again later',
    keyGenerator: (req) => {
        const userId = req.user?.id;
        return userId ? `user:${userId}:export` : `ip:${req.ip}:export`;
    }
});
// Admin operations rate limiter
exports.adminRateLimit = (0, exports.createRateLimiter)({
    windowMs: 5 * 60 * 1000, // 5 minutes
    max: 50, // 50 admin operations per 5 minutes
    message: 'Too many admin operations, please try again later',
    keyGenerator: (req) => {
        const userId = req.user?.id;
        return `admin:${userId}`;
    }
});
// Login rate limiter
exports.loginRateLimit = (0, exports.createRateLimiter)({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // 5 login attempts per 15 minutes
    message: 'Too many login attempts, please try again later',
    keyGenerator: (req) => `login:${req.ip}`,
    skipSuccessfulRequests: true
});
// Password reset rate limiter
exports.passwordResetRateLimit = (0, exports.createRateLimiter)({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 3, // 3 password reset attempts per hour
    message: 'Too many password reset attempts, please try again later',
    keyGenerator: (req) => `password-reset:${req.ip}`
});
// Dynamic rate limiter based on user role
const createDynamicRateLimit = (req) => {
    const user = req.user;
    if (!user) {
        // Anonymous users - strict limits
        return (0, exports.createRateLimiter)({
            windowMs: 15 * 60 * 1000,
            max: 20,
            message: 'Please login for higher rate limits'
        });
    }
    switch (user.role) {
        case 'admin':
            return (0, exports.createRateLimiter)({
                windowMs: 15 * 60 * 1000,
                max: 1000,
                message: 'Admin rate limit exceeded'
            });
        case 'data_manager':
            return (0, exports.createRateLimiter)({
                windowMs: 15 * 60 * 1000,
                max: 500,
                message: 'Data manager rate limit exceeded'
            });
        case 'premium_user':
            return (0, exports.createRateLimiter)({
                windowMs: 15 * 60 * 1000,
                max: 200,
                message: 'Premium user rate limit exceeded'
            });
        default:
            return (0, exports.createRateLimiter)({
                windowMs: 15 * 60 * 1000,
                max: 100,
                message: 'User rate limit exceeded'
            });
    }
};
exports.createDynamicRateLimit = createDynamicRateLimit;
//# sourceMappingURL=rateLimiter.js.map