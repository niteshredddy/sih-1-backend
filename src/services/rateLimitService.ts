import { Redis } from 'ioredis';
import { Request, Response, NextFunction } from 'express';
import { RateLimitConfig, SecurityConfig } from '../types/auth';
import { AuditService } from './auditService';

interface RateLimitInfo {
  totalHits: number;
  totalTime: number;
  resetTime: Date;
  remaining: number;
}

interface SlidingWindowCounter {
  windowStart: number;
  count: number;
}

export class RateLimitService {
  private redis: Redis;
  private auditService: AuditService;
  private config: SecurityConfig;

  constructor(redis: Redis, auditService: AuditService, config: SecurityConfig) {
    this.redis = redis;
    this.auditService = auditService;
    this.config = config;
  }

  /**
   * Create rate limit middleware for Express
   */
  createRateLimit(type: 'login' | 'register' | 'passwordReset' | 'general') {
    const rateLimitConfig = this.config.rateLimit[type];
    
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        const key = this.generateKey(req, rateLimitConfig);
        const result = await this.checkRateLimit(key, rateLimitConfig);

        // Set rate limit headers
        res.set({
          'X-RateLimit-Limit': rateLimitConfig.maxRequests.toString(),
          'X-RateLimit-Remaining': Math.max(0, result.remaining).toString(),
          'X-RateLimit-Reset': new Date(result.resetTime).toISOString(),
          'X-RateLimit-RetryAfter': Math.ceil((result.resetTime.getTime() - Date.now()) / 1000).toString()
        });

        if (result.remaining < 0) {
          // Rate limit exceeded
          await this.auditService.log({
            action: 'rate_limit_exceeded',
            resource: 'api',
            details: {
              endpoint: req.path,
              method: req.method,
              key,
              limit: rateLimitConfig.maxRequests,
              window: rateLimitConfig.windowMs,
              userAgent: req.get('User-Agent'),
              totalHits: result.totalHits
            },
            ipAddress: this.getClientIP(req),
            userAgent: req.get('User-Agent') || 'unknown',
            severity: 'high',
            status: 'failure'
          });

          return res.status(429).json({
            success: false,
            message: 'Too many requests. Please try again later.',
            retryAfter: Math.ceil((result.resetTime.getTime() - Date.now()) / 1000)
          });
        }

        next();
      } catch (error) {
        console.error('Rate limit error:', error);
        // On error, allow the request to proceed to avoid blocking legitimate users
        next();
      }
    };
  }

  /**
   * Check rate limit using sliding window counter algorithm
   */
  private async checkRateLimit(key: string, config: RateLimitConfig): Promise<RateLimitInfo> {
    const now = Date.now();
    const windowStart = now - config.windowMs;
    
    // Use Redis pipeline for atomic operations
    const pipeline = this.redis.pipeline();
    
    // Remove expired entries
    pipeline.zremrangebyscore(key, '-inf', windowStart);
    
    // Count current requests in window
    pipeline.zcard(key);
    
    // Add current request
    pipeline.zadd(key, now, `${now}-${Math.random()}`);
    
    // Set expiry
    pipeline.expire(key, Math.ceil(config.windowMs / 1000));
    
    const results = await pipeline.exec();
    
    if (!results) {
      throw new Error('Redis pipeline failed');
    }

    const currentCount = (results[1][1] as number) || 0;
    const resetTime = new Date(now + config.windowMs);
    
    return {
      totalHits: currentCount + 1,
      totalTime: config.windowMs,
      resetTime,
      remaining: config.maxRequests - (currentCount + 1)
    };
  }

  /**
   * Advanced DDoS protection with multiple detection methods
   */
  async checkDDoSProtection(req: Request): Promise<{ blocked: boolean; reason?: string }> {
    const clientIP = this.getClientIP(req);
    const userAgent = req.get('User-Agent') || 'unknown';
    const now = Date.now();

    try {
      // 1. Check IP-based rate limiting (stricter than normal rate limits)
      const ipKey = `ddos:ip:${clientIP}`;
      const ipRequests = await this.redis.incr(ipKey);
      
      if (ipRequests === 1) {
        await this.redis.expire(ipKey, 60); // 1 minute window
      }

      if (ipRequests > 100) { // 100 requests per minute per IP
        await this.logDDoSAttempt(clientIP, userAgent, 'ip_rate_limit', { requests: ipRequests });
        return { blocked: true, reason: 'IP rate limit exceeded' };
      }

      // 2. Check for suspicious patterns
      const suspiciousCheck = await this.checkSuspiciousPatterns(req);
      if (suspiciousCheck.suspicious) {
        await this.logDDoSAttempt(clientIP, userAgent, 'suspicious_pattern', suspiciousCheck.details);
        return { blocked: true, reason: suspiciousCheck.reason };
      }

      // 3. Check User-Agent patterns
      if (this.isSuspiciousUserAgent(userAgent)) {
        await this.logDDoSAttempt(clientIP, userAgent, 'suspicious_user_agent', { userAgent });
        return { blocked: true, reason: 'Suspicious user agent' };
      }

      // 4. Check request size and patterns
      const requestCheck = await this.checkRequestPatterns(req);
      if (requestCheck.suspicious) {
        await this.logDDoSAttempt(clientIP, userAgent, 'suspicious_request', requestCheck.details);
        return { blocked: true, reason: requestCheck.reason };
      }

      // 5. Geographic anomaly detection
      const geoCheck = await this.checkGeographicAnomalies(clientIP);
      if (geoCheck.suspicious) {
        await this.logDDoSAttempt(clientIP, userAgent, 'geographic_anomaly', geoCheck.details);
        // Don't block for geographic anomalies, just log
      }

      return { blocked: false };
    } catch (error) {
      console.error('DDoS protection error:', error);
      return { blocked: false }; // Fail open to avoid blocking legitimate users
    }
  }

  /**
   * Check for suspicious request patterns
   */
  private async checkSuspiciousPatterns(req: Request): Promise<{
    suspicious: boolean;
    reason?: string;
    details?: any;
  }> {
    const clientIP = this.getClientIP(req);
    const path = req.path;
    const method = req.method;

    // Check for rapid identical requests
    const requestSignature = `${clientIP}:${method}:${path}`;
    const signatureKey = `pattern:${requestSignature}`;
    
    const recentRequests = await this.redis.incr(signatureKey);
    if (recentRequests === 1) {
      await this.redis.expire(signatureKey, 10); // 10 second window
    }

    if (recentRequests > 20) { // More than 20 identical requests in 10 seconds
      return {
        suspicious: true,
        reason: 'Rapid identical requests',
        details: { requests: recentRequests, signature: requestSignature }
      };
    }

    // Check for scanning patterns (accessing many different endpoints)
    const scanKey = `scan:${clientIP}`;
    await this.redis.sadd(scanKey, path);
    await this.redis.expire(scanKey, 300); // 5 minute window
    
    const uniquePaths = await this.redis.scard(scanKey);
    if (uniquePaths > 50) { // More than 50 unique paths in 5 minutes
      return {
        suspicious: true,
        reason: 'Potential scanning activity',
        details: { uniquePaths, ip: clientIP }
      };
    }

    // Check for SQL injection or XSS attempts in query parameters
    const queryString = req.url.split('?')[1] || '';
    const suspiciousPatterns = [
      /union\s+select/i,
      /<script/i,
      /javascript:/i,
      /onload=/i,
      /onerror=/i,
      /eval\(/i,
      /exec\(/i
    ];

    for (const pattern of suspiciousPatterns) {
      if (pattern.test(queryString) || pattern.test(JSON.stringify(req.body))) {
        return {
          suspicious: true,
          reason: 'Potential injection attack',
          details: { pattern: pattern.source, query: queryString }
        };
      }
    }

    return { suspicious: false };
  }

  /**
   * Check for suspicious User-Agent strings
   */
  private isSuspiciousUserAgent(userAgent: string): boolean {
    const suspiciousPatterns = [
      /bot/i,
      /crawler/i,
      /spider/i,
      /scraper/i,
      /curl/i,
      /wget/i,
      /python/i,
      /java/i,
      /go-http-client/i,
      /^$/,
      /^-$/
    ];

    // Very short or very long user agents are suspicious
    if (userAgent.length < 10 || userAgent.length > 500) {
      return true;
    }

    return suspiciousPatterns.some(pattern => pattern.test(userAgent));
  }

  /**
   * Check request patterns for anomalies
   */
  private async checkRequestPatterns(req: Request): Promise<{
    suspicious: boolean;
    reason?: string;
    details?: any;
  }> {
    // Check request size
    const contentLength = parseInt(req.get('Content-Length') || '0');
    if (contentLength > 10 * 1024 * 1024) { // 10MB limit
      return {
        suspicious: true,
        reason: 'Request too large',
        details: { contentLength }
      };
    }

    // Check for excessive headers
    const headerCount = Object.keys(req.headers).length;
    if (headerCount > 50) {
      return {
        suspicious: true,
        reason: 'Too many headers',
        details: { headerCount }
      };
    }

    // Check for malformed requests
    const contentType = req.get('Content-Type') || '';
    if (req.method === 'POST' && contentLength > 0 && !contentType) {
      return {
        suspicious: true,
        reason: 'Missing content type',
        details: { method: req.method, contentLength }
      };
    }

    return { suspicious: false };
  }

  /**
   * Check for geographic anomalies (simplified implementation)
   */
  private async checkGeographicAnomalies(clientIP: string): Promise<{
    suspicious: boolean;
    details?: any;
  }> {
    // In a real implementation, you would use a GeoIP service
    // This is a simplified version for demonstration
    
    const geoKey = `geo:${clientIP}`;
    const lastSeen = await this.redis.get(geoKey);
    
    if (lastSeen) {
      const timeDiff = Date.now() - parseInt(lastSeen);
      if (timeDiff < 60000) { // Less than 1 minute
        // In real implementation, check if IP is from different country
        // For now, just log the rapid access
        return {
          suspicious: false, // Don't block, just monitor
          details: { rapidAccess: true, timeDiff }
        };
      }
    }

    await this.redis.setex(geoKey, 3600, Date.now().toString()); // Store for 1 hour
    return { suspicious: false };
  }

  /**
   * Generate rate limit key based on request
   */
  private generateKey(req: Request, config: RateLimitConfig): string {
    if (config.keyGenerator) {
      return config.keyGenerator(req);
    }

    // Default key generation
    const clientIP = this.getClientIP(req);
    const userId = (req as any).user?.id;
    
    if (userId) {
      return `ratelimit:user:${userId}:${req.path}`;
    }
    
    return `ratelimit:ip:${clientIP}:${req.path}`;
  }

  /**
   * Get client IP address with proxy support
   */
  private getClientIP(req: Request): string {
    return (
      req.get('CF-Connecting-IP') || // Cloudflare
      req.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
      req.get('X-Real-IP') ||
      req.connection.remoteAddress ||
      req.socket.remoteAddress ||
      'unknown'
    );
  }

  /**
   * Log DDoS attempt
   */
  private async logDDoSAttempt(
    clientIP: string,
    userAgent: string,
    type: string,
    details: any
  ): Promise<void> {
    await this.auditService.log({
      action: 'ddos_attempt',
      resource: 'security',
      details: {
        type,
        clientIP,
        userAgent,
        ...details,
        timestamp: new Date().toISOString()
      },
      ipAddress: clientIP,
      userAgent,
      severity: 'critical',
      status: 'failure'
    });

    // Add IP to temporary blacklist
    const blacklistKey = `blacklist:ip:${clientIP}`;
    await this.redis.setex(blacklistKey, 3600, type); // 1 hour blacklist
  }

  /**
   * Check if IP is blacklisted
   */
  async isIPBlacklisted(clientIP: string): Promise<{ blacklisted: boolean; reason?: string }> {
    const blacklistKey = `blacklist:ip:${clientIP}`;
    const reason = await this.redis.get(blacklistKey);
    
    return {
      blacklisted: reason !== null,
      reason: reason || undefined
    };
  }

  /**
   * Whitelist an IP address
   */
  async whitelistIP(
    clientIP: string,
    adminId: string,
    reason: string,
    expiresIn?: number
  ): Promise<void> {
    const whitelistKey = `whitelist:ip:${clientIP}`;
    const whitelistData = {
      adminId,
      reason,
      createdAt: new Date().toISOString()
    };

    if (expiresIn) {
      await this.redis.setex(whitelistKey, expiresIn, JSON.stringify(whitelistData));
    } else {
      await this.redis.set(whitelistKey, JSON.stringify(whitelistData));
    }

    // Remove from blacklist if present
    await this.redis.del(`blacklist:ip:${clientIP}`);

    await this.auditService.log({
      userId: adminId,
      action: 'ip_whitelisted',
      resource: 'security',
      details: { clientIP, reason },
      ipAddress: 'admin',
      userAgent: 'admin',
      severity: 'medium',
      status: 'success'
    });
  }

  /**
   * Check if IP is whitelisted
   */
  async isIPWhitelisted(clientIP: string): Promise<boolean> {
    const whitelistKey = `whitelist:ip:${clientIP}`;
    const result = await this.redis.get(whitelistKey);
    return result !== null;
  }

  /**
   * Get rate limit statistics
   */
  async getRateLimitStats(): Promise<{
    totalRequests: number;
    blockedRequests: number;
    topIPs: Array<{ ip: string; requests: number }>;
    topEndpoints: Array<{ endpoint: string; requests: number }>;
  }> {
    try {
      // This is a simplified implementation
      // In production, you might want to use more sophisticated analytics
      
      const pattern = 'ratelimit:*';
      const keys = await this.redis.keys(pattern);
      
      const stats = {
        totalRequests: 0,
        blockedRequests: 0,
        topIPs: [] as Array<{ ip: string; requests: number }>,
        topEndpoints: [] as Array<{ endpoint: string; requests: number }>
      };

      // Count total requests from rate limit keys
      for (const key of keys) {
        const count = await this.redis.zcard(key);
        stats.totalRequests += count;
      }

      // Get blocked requests from audit logs (simplified)
      const blockedPattern = 'audit:*';
      const auditKeys = await this.redis.keys(blockedPattern);
      
      for (const key of auditKeys) {
        const logData = await this.redis.get(key);
        if (logData) {
          const log = JSON.parse(logData);
          if (log.action === 'rate_limit_exceeded') {
            stats.blockedRequests++;
          }
        }
      }

      return stats;
    } catch (error) {
      console.error('Error getting rate limit stats:', error);
      return {
        totalRequests: 0,
        blockedRequests: 0,
        topIPs: [],
        topEndpoints: []
      };
    }
  }

  /**
   * Clean up expired rate limit data
   */
  async cleanupExpiredData(): Promise<void> {
    try {
      const patterns = ['ratelimit:*', 'ddos:*', 'pattern:*', 'scan:*', 'geo:*'];
      let cleanedCount = 0;

      for (const pattern of patterns) {
        const keys = await this.redis.keys(pattern);
        
        for (const key of keys) {
          const ttl = await this.redis.ttl(key);
          if (ttl === -1) { // No expiry set
            await this.redis.expire(key, 3600); // Set 1 hour expiry
          } else if (ttl === -2) { // Key doesn't exist
            cleanedCount++;
          }
        }
      }

      if (cleanedCount > 0) {
        await this.auditService.log({
          action: 'rate_limit_cleanup',
          resource: 'system',
          details: { cleanedCount },
          ipAddress: 'system',
          userAgent: 'system',
          severity: 'low',
          status: 'success'
        });
      }
    } catch (error) {
      console.error('Error cleaning up rate limit data:', error);
    }
  }
}
