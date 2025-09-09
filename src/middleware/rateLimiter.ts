import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import Redis from 'ioredis';
import { Request, Response } from 'express';
import { RateLimitError } from './errorHandler';

// Redis client for rate limiting
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

// Rate limit configurations
export const createRateLimiter = (options: {
  windowMs: number;
  max: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
  skipSuccessfulRequests?: boolean;
  skipFailedRequests?: boolean;
}) => {
  return rateLimit({
    store: new RedisStore({
      sendCommand: (...args: string[]) => redis.call(...args),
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
    keyGenerator: options.keyGenerator || ((req: Request) => {
      return `${req.ip}:${req.path}`;
    }),
    skipSuccessfulRequests: options.skipSuccessfulRequests || false,
    skipFailedRequests: options.skipFailedRequests || false,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req: Request, res: Response) => {
      throw new RateLimitError(options.message);
    }
  });
};

// General API rate limiter
export const generalRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // 100 requests per 15 minutes
  message: 'Too many requests from this IP, please try again later'
});

// Strict rate limiter for sensitive operations
export const strictRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 requests per 15 minutes
  message: 'Too many requests for this operation, please try again later'
});

// Search rate limiter
export const searchRateLimit = createRateLimiter({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 30, // 30 searches per minute
  message: 'Too many search requests, please try again later',
  keyGenerator: (req: Request) => {
    const userId = (req as any).user?.id;
    return userId ? `user:${userId}:search` : `ip:${req.ip}:search`;
  }
});

// Bulk operations rate limiter
export const bulkOperationRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5, // 5 bulk operations per hour
  message: 'Too many bulk operations, please try again later',
  keyGenerator: (req: Request) => {
    const userId = (req as any).user?.id;
    return userId ? `user:${userId}:bulk` : `ip:${req.ip}:bulk`;
  }
});

// Export rate limiter
export const exportRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // 3 exports per hour
  message: 'Too many export requests, please try again later',
  keyGenerator: (req: Request) => {
    const userId = (req as any).user?.id;
    return userId ? `user:${userId}:export` : `ip:${req.ip}:export`;
  }
});

// Admin operations rate limiter
export const adminRateLimit = createRateLimiter({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 50, // 50 admin operations per 5 minutes
  message: 'Too many admin operations, please try again later',
  keyGenerator: (req: Request) => {
    const userId = (req as any).user?.id;
    return `admin:${userId}`;
  }
});

// Login rate limiter
export const loginRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 login attempts per 15 minutes
  message: 'Too many login attempts, please try again later',
  keyGenerator: (req: Request) => `login:${req.ip}`,
  skipSuccessfulRequests: true
});

// Password reset rate limiter
export const passwordResetRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // 3 password reset attempts per hour
  message: 'Too many password reset attempts, please try again later',
  keyGenerator: (req: Request) => `password-reset:${req.ip}`
});

// Dynamic rate limiter based on user role
export const createDynamicRateLimit = (req: Request) => {
  const user = (req as any).user;
  
  if (!user) {
    // Anonymous users - strict limits
    return createRateLimiter({
      windowMs: 15 * 60 * 1000,
      max: 20,
      message: 'Please login for higher rate limits'
    });
  }

  switch (user.role) {
    case 'admin':
      return createRateLimiter({
        windowMs: 15 * 60 * 1000,
        max: 1000,
        message: 'Admin rate limit exceeded'
      });
    
    case 'data_manager':
      return createRateLimiter({
        windowMs: 15 * 60 * 1000,
        max: 500,
        message: 'Data manager rate limit exceeded'
      });
    
    case 'premium_user':
      return createRateLimiter({
        windowMs: 15 * 60 * 1000,
        max: 200,
        message: 'Premium user rate limit exceeded'
      });
    
    default:
      return createRateLimiter({
        windowMs: 15 * 60 * 1000,
        max: 100,
        message: 'User rate limit exceeded'
      });
  }
};
