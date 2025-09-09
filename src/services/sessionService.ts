import { Redis } from 'ioredis';
import crypto from 'crypto';
import { Session, DeviceInfo, SecurityConfig } from '../types/auth';
import { AuditService } from './auditService';

export class SessionService {
  private redis: Redis;
  private auditService: AuditService;
  private config: SecurityConfig;

  constructor(redis: Redis, auditService: AuditService, config: SecurityConfig) {
    this.redis = redis;
    this.auditService = auditService;
    this.config = config;
  }

  /**
   * Create a new session
   */
  async createSession(
    userId: string,
    deviceInfo: DeviceInfo,
    ipAddress: string,
    userAgent: string
  ): Promise<Session> {
    const sessionId = crypto.randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.config.session.inactivityTimeout * 1000);

    const session: Session = {
      id: sessionId,
      userId,
      deviceInfo,
      ipAddress,
      userAgent,
      isActive: true,
      createdAt: now,
      lastAccessedAt: now,
      expiresAt,
      refreshTokenVersion: 1
    };

    // Check for concurrent sessions limit
    await this.enforceSessionLimit(userId);

    // Store session in Redis
    await this.redis.setex(
      `session:${sessionId}`,
      this.config.session.inactivityTimeout,
      JSON.stringify(session)
    );

    // Add to user's active sessions
    await this.redis.sadd(`user_sessions:${userId}`, sessionId);

    // Set session expiry
    await this.redis.expireat(`user_sessions:${userId}`, Math.floor(expiresAt.getTime() / 1000));

    await this.auditService.log({
      userId,
      action: 'session_create',
      resource: 'session',
      resourceId: sessionId,
      details: { deviceInfo, ipAddress },
      ipAddress,
      userAgent,
      severity: 'low',
      status: 'success'
    });

    return session;
  }

  /**
   * Get session by ID
   */
  async getSession(sessionId: string): Promise<Session | null> {
    try {
      const sessionData = await this.redis.get(`session:${sessionId}`);
      if (!sessionData) {
        return null;
      }

      const session: Session = JSON.parse(sessionData);
      
      // Check if session has expired
      if (new Date() > new Date(session.expiresAt)) {
        await this.invalidateSession(sessionId);
        return null;
      }

      return session;
    } catch (error) {
      console.error('Error getting session:', error);
      return null;
    }
  }

  /**
   * Update session last accessed time
   */
  async updateSessionAccess(sessionId: string): Promise<void> {
    try {
      const session = await this.getSession(sessionId);
      if (!session) {
        return;
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + this.config.session.inactivityTimeout * 1000);

      session.lastAccessedAt = now;
      session.expiresAt = expiresAt;

      // Update session in Redis
      await this.redis.setex(
        `session:${sessionId}`,
        this.config.session.inactivityTimeout,
        JSON.stringify(session)
      );
    } catch (error) {
      console.error('Error updating session access:', error);
    }
  }

  /**
   * Invalidate a session
   */
  async invalidateSession(sessionId: string): Promise<void> {
    try {
      const session = await this.getSession(sessionId);
      if (!session) {
        return;
      }

      // Remove from Redis
      await this.redis.del(`session:${sessionId}`);
      
      // Remove from user's active sessions
      await this.redis.srem(`user_sessions:${session.userId}`, sessionId);

      await this.auditService.log({
        userId: session.userId,
        action: 'session_invalidate',
        resource: 'session',
        resourceId: sessionId,
        details: { reason: 'manual_logout' },
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
        severity: 'low',
        status: 'success'
      });
    } catch (error) {
      console.error('Error invalidating session:', error);
    }
  }

  /**
   * Invalidate all sessions for a user
   */
  async invalidateAllUserSessions(userId: string, exceptSessionId?: string): Promise<void> {
    try {
      const sessionIds = await this.redis.smembers(`user_sessions:${userId}`);
      
      for (const sessionId of sessionIds) {
        if (exceptSessionId && sessionId === exceptSessionId) {
          continue;
        }
        
        await this.invalidateSession(sessionId);
      }

      await this.auditService.log({
        userId,
        action: 'sessions_invalidate_all',
        resource: 'session',
        details: { 
          count: sessionIds.length,
          exceptSessionId 
        },
        ipAddress: 'system',
        userAgent: 'system',
        severity: 'medium',
        status: 'success'
      });
    } catch (error) {
      console.error('Error invalidating all user sessions:', error);
    }
  }

  /**
   * Get all active sessions for a user
   */
  async getUserSessions(userId: string): Promise<Session[]> {
    try {
      const sessionIds = await this.redis.smembers(`user_sessions:${userId}`);
      const sessions: Session[] = [];

      for (const sessionId of sessionIds) {
        const session = await this.getSession(sessionId);
        if (session && session.isActive) {
          sessions.push(session);
        }
      }

      return sessions.sort((a, b) => 
        new Date(b.lastAccessedAt).getTime() - new Date(a.lastAccessedAt).getTime()
      );
    } catch (error) {
      console.error('Error getting user sessions:', error);
      return [];
    }
  }

  /**
   * Enforce maximum concurrent sessions limit
   */
  private async enforceSessionLimit(userId: string): Promise<void> {
    try {
      const sessionIds = await this.redis.smembers(`user_sessions:${userId}`);
      
      if (sessionIds.length >= this.config.session.maxConcurrentSessions) {
        // Get all sessions with their last accessed times
        const sessionsWithTime: Array<{ id: string; lastAccessed: Date }> = [];
        
        for (const sessionId of sessionIds) {
          const session = await this.getSession(sessionId);
          if (session) {
            sessionsWithTime.push({
              id: sessionId,
              lastAccessed: new Date(session.lastAccessedAt)
            });
          }
        }

        // Sort by last accessed time (oldest first)
        sessionsWithTime.sort((a, b) => 
          a.lastAccessed.getTime() - b.lastAccessed.getTime()
        );

        // Remove oldest sessions to make room
        const sessionsToRemove = sessionsWithTime.length - this.config.session.maxConcurrentSessions + 1;
        
        for (let i = 0; i < sessionsToRemove; i++) {
          await this.invalidateSession(sessionsWithTime[i].id);
        }

        await this.auditService.log({
          userId,
          action: 'session_limit_enforced',
          resource: 'session',
          details: { 
            removedSessions: sessionsToRemove,
            maxAllowed: this.config.session.maxConcurrentSessions
          },
          ipAddress: 'system',
          userAgent: 'system',
          severity: 'medium',
          status: 'success'
        });
      }
    } catch (error) {
      console.error('Error enforcing session limit:', error);
    }
  }

  /**
   * Clean up expired sessions
   */
  async cleanupExpiredSessions(): Promise<void> {
    try {
      // This would typically be run as a scheduled job
      const pattern = 'session:*';
      const keys = await this.redis.keys(pattern);
      let cleanedCount = 0;

      for (const key of keys) {
        const sessionData = await this.redis.get(key);
        if (sessionData) {
          const session: Session = JSON.parse(sessionData);
          
          if (new Date() > new Date(session.expiresAt)) {
            await this.invalidateSession(session.id);
            cleanedCount++;
          }
        }
      }

      if (cleanedCount > 0) {
        await this.auditService.log({
          action: 'sessions_cleanup',
          resource: 'session',
          details: { cleanedCount },
          ipAddress: 'system',
          userAgent: 'system',
          severity: 'low',
          status: 'success'
        });
      }
    } catch (error) {
      console.error('Error cleaning up expired sessions:', error);
    }
  }

  /**
   * Get session statistics
   */
  async getSessionStats(): Promise<{
    totalActiveSessions: number;
    sessionsByDevice: Record<string, number>;
    averageSessionDuration: number;
  }> {
    try {
      const pattern = 'session:*';
      const keys = await this.redis.keys(pattern);
      
      const stats = {
        totalActiveSessions: 0,
        sessionsByDevice: {} as Record<string, number>,
        averageSessionDuration: 0
      };

      let totalDuration = 0;

      for (const key of keys) {
        const sessionData = await this.redis.get(key);
        if (sessionData) {
          const session: Session = JSON.parse(sessionData);
          
          if (session.isActive && new Date() <= new Date(session.expiresAt)) {
            stats.totalActiveSessions++;
            
            const deviceType = session.deviceInfo.type;
            stats.sessionsByDevice[deviceType] = (stats.sessionsByDevice[deviceType] || 0) + 1;
            
            const duration = new Date().getTime() - new Date(session.createdAt).getTime();
            totalDuration += duration;
          }
        }
      }

      if (stats.totalActiveSessions > 0) {
        stats.averageSessionDuration = totalDuration / stats.totalActiveSessions;
      }

      return stats;
    } catch (error) {
      console.error('Error getting session stats:', error);
      return {
        totalActiveSessions: 0,
        sessionsByDevice: {},
        averageSessionDuration: 0
      };
    }
  }

  /**
   * Increment refresh token version for a session
   */
  async incrementTokenVersion(sessionId: string): Promise<void> {
    try {
      const session = await this.getSession(sessionId);
      if (!session) {
        return;
      }

      session.refreshTokenVersion++;
      
      await this.redis.setex(
        `session:${sessionId}`,
        this.config.session.inactivityTimeout,
        JSON.stringify(session)
      );
    } catch (error) {
      console.error('Error incrementing token version:', error);
    }
  }

  /**
   * Check if session is blacklisted
   */
  async isSessionBlacklisted(sessionId: string): Promise<boolean> {
    try {
      const result = await this.redis.get(`blacklist:${sessionId}`);
      return result !== null;
    } catch (error) {
      console.error('Error checking session blacklist:', error);
      return false;
    }
  }

  /**
   * Get device fingerprint for enhanced security
   */
  generateDeviceFingerprint(userAgent: string, ipAddress: string, additionalData?: any): string {
    const data = {
      userAgent,
      ipAddress,
      ...additionalData
    };
    
    return crypto
      .createHash('sha256')
      .update(JSON.stringify(data))
      .digest('hex');
  }

  /**
   * Detect suspicious session activity
   */
  async detectSuspiciousActivity(
    userId: string,
    newSession: Partial<Session>
  ): Promise<{ suspicious: boolean; reasons: string[] }> {
    try {
      const existingSessions = await this.getUserSessions(userId);
      const reasons: string[] = [];

      if (existingSessions.length === 0) {
        return { suspicious: false, reasons: [] };
      }

      const lastSession = existingSessions[0];

      // Check for rapid location changes
      if (lastSession.deviceInfo.location && newSession.deviceInfo?.location) {
        const timeDiff = new Date().getTime() - new Date(lastSession.lastAccessedAt).getTime();
        const hoursDiff = timeDiff / (1000 * 60 * 60);

        if (hoursDiff < 2 && 
            lastSession.deviceInfo.location.country !== newSession.deviceInfo.location.country) {
          reasons.push('Rapid geographical location change');
        }
      }

      // Check for unusual device types
      const deviceTypes = existingSessions.map(s => s.deviceInfo.type);
      const uniqueDeviceTypes = new Set(deviceTypes);
      
      if (newSession.deviceInfo && !uniqueDeviceTypes.has(newSession.deviceInfo.type)) {
        if (uniqueDeviceTypes.size >= 2) {
          reasons.push('New device type detected');
        }
      }

      // Check for multiple simultaneous sessions from different IPs
      const recentSessions = existingSessions.filter(s => 
        new Date().getTime() - new Date(s.lastAccessedAt).getTime() < 30 * 60 * 1000 // 30 minutes
      );

      const uniqueIPs = new Set(recentSessions.map(s => s.ipAddress));
      if (newSession.ipAddress && uniqueIPs.size >= 2 && !uniqueIPs.has(newSession.ipAddress)) {
        reasons.push('Multiple simultaneous sessions from different IP addresses');
      }

      return {
        suspicious: reasons.length > 0,
        reasons
      };
    } catch (error) {
      console.error('Error detecting suspicious activity:', error);
      return { suspicious: false, reasons: [] };
    }
  }
}
