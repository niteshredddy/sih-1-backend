import { Redis } from 'ioredis';
import { AuditLog, AuditAction } from '../types/auth';

export class AuditService {
  private redis: Redis;
  private logQueue: AuditLog[] = [];
  private batchSize = 100;
  private flushInterval = 5000; // 5 seconds

  constructor(redis: Redis) {
    this.redis = redis;
    this.startBatchProcessor();
  }

  /**
   * Log an audit event
   */
  async log(logData: Omit<AuditLog, 'id' | 'timestamp'>): Promise<void> {
    const auditLog: AuditLog = {
      id: this.generateLogId(),
      timestamp: new Date(),
      ...logData
    };

    // Add to queue for batch processing
    this.logQueue.push(auditLog);

    // For critical events, flush immediately
    if (auditLog.severity === 'critical') {
      await this.flushLogs();
    }
  }

  /**
   * Get audit logs with filtering and pagination
   */
  async getLogs(filters: {
    userId?: string;
    action?: AuditAction;
    resource?: string;
    severity?: string;
    status?: string;
    startDate?: Date;
    endDate?: Date;
    limit?: number;
    offset?: number;
  }): Promise<{ logs: AuditLog[]; total: number }> {
    try {
      // Build Redis search pattern
      let pattern = 'audit:*';
      const searchKeys: string[] = [];

      // Get all audit log keys
      const keys = await this.redis.keys(pattern);
      const logs: AuditLog[] = [];

      // Fetch and filter logs
      for (const key of keys) {
        const logData = await this.redis.get(key);
        if (logData) {
          const log: AuditLog = JSON.parse(logData);
          
          // Apply filters
          if (filters.userId && log.userId !== filters.userId) continue;
          if (filters.action && log.action !== filters.action) continue;
          if (filters.resource && log.resource !== filters.resource) continue;
          if (filters.severity && log.severity !== filters.severity) continue;
          if (filters.status && log.status !== filters.status) continue;
          if (filters.startDate && new Date(log.timestamp) < filters.startDate) continue;
          if (filters.endDate && new Date(log.timestamp) > filters.endDate) continue;

          logs.push(log);
        }
      }

      // Sort by timestamp (newest first)
      logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      // Apply pagination
      const offset = filters.offset || 0;
      const limit = filters.limit || 50;
      const paginatedLogs = logs.slice(offset, offset + limit);

      return {
        logs: paginatedLogs,
        total: logs.length
      };
    } catch (error) {
      console.error('Error getting audit logs:', error);
      return { logs: [], total: 0 };
    }
  }

  /**
   * Get audit statistics
   */
  async getStats(timeRange: 'hour' | 'day' | 'week' | 'month' = 'day'): Promise<{
    totalEvents: number;
    eventsByAction: Record<string, number>;
    eventsBySeverity: Record<string, number>;
    eventsByStatus: Record<string, number>;
    suspiciousActivities: number;
  }> {
    try {
      const now = new Date();
      let startDate: Date;

      switch (timeRange) {
        case 'hour':
          startDate = new Date(now.getTime() - 60 * 60 * 1000);
          break;
        case 'day':
          startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
          break;
        case 'week':
          startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          break;
        case 'month':
          startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          break;
      }

      const { logs } = await this.getLogs({ startDate, limit: 10000 });

      const stats = {
        totalEvents: logs.length,
        eventsByAction: {} as Record<string, number>,
        eventsBySeverity: {} as Record<string, number>,
        eventsByStatus: {} as Record<string, number>,
        suspiciousActivities: 0
      };

      logs.forEach(log => {
        // Count by action
        stats.eventsByAction[log.action] = (stats.eventsByAction[log.action] || 0) + 1;
        
        // Count by severity
        stats.eventsBySeverity[log.severity] = (stats.eventsBySeverity[log.severity] || 0) + 1;
        
        // Count by status
        stats.eventsByStatus[log.status] = (stats.eventsByStatus[log.status] || 0) + 1;
        
        // Count suspicious activities
        if (log.action === AuditAction.SUSPICIOUS_ACTIVITY || 
            log.action === AuditAction.UNAUTHORIZED_ACCESS ||
            log.action === AuditAction.RATE_LIMIT_EXCEEDED) {
          stats.suspiciousActivities++;
        }
      });

      return stats;
    } catch (error) {
      console.error('Error getting audit stats:', error);
      return {
        totalEvents: 0,
        eventsByAction: {},
        eventsBySeverity: {},
        eventsByStatus: {},
        suspiciousActivities: 0
      };
    }
  }

  /**
   * Export audit logs for compliance
   */
  async exportLogs(filters: {
    userId?: string;
    startDate: Date;
    endDate: Date;
    format: 'json' | 'csv';
  }): Promise<string> {
    try {
      const { logs } = await this.getLogs({
        userId: filters.userId,
        startDate: filters.startDate,
        endDate: filters.endDate,
        limit: 100000 // Large limit for export
      });

      if (filters.format === 'csv') {
        return this.convertToCSV(logs);
      } else {
        return JSON.stringify(logs, null, 2);
      }
    } catch (error) {
      console.error('Error exporting audit logs:', error);
      throw new Error('Failed to export audit logs');
    }
  }

  /**
   * Detect anomalous patterns in audit logs
   */
  async detectAnomalies(): Promise<{
    anomalies: Array<{
      type: string;
      description: string;
      severity: 'low' | 'medium' | 'high';
      affectedUsers: string[];
      timestamp: Date;
    }>;
  }> {
    try {
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const { logs } = await this.getLogs({ startDate: oneHourAgo, limit: 10000 });

      const anomalies: Array<{
        type: string;
        description: string;
        severity: 'low' | 'medium' | 'high';
        affectedUsers: string[];
        timestamp: Date;
      }> = [];

      // Detect multiple failed login attempts
      const failedLogins = logs.filter(log => 
        log.action === AuditAction.LOGIN && log.status === 'failure'
      );

      const failedLoginsByUser = new Map<string, AuditLog[]>();
      failedLogins.forEach(log => {
        if (log.userId) {
          if (!failedLoginsByUser.has(log.userId)) {
            failedLoginsByUser.set(log.userId, []);
          }
          failedLoginsByUser.get(log.userId)!.push(log);
        }
      });

      failedLoginsByUser.forEach((userLogs, userId) => {
        if (userLogs.length >= 5) {
          anomalies.push({
            type: 'multiple_failed_logins',
            description: `User ${userId} has ${userLogs.length} failed login attempts in the last hour`,
            severity: userLogs.length >= 10 ? 'high' : 'medium',
            affectedUsers: [userId],
            timestamp: new Date()
          });
        }
      });

      // Detect unusual access patterns
      const accessLogs = logs.filter(log => 
        log.action === AuditAction.DATA_VIEW || log.action === AuditAction.DATA_EXPORT
      );

      const accessByUser = new Map<string, AuditLog[]>();
      accessLogs.forEach(log => {
        if (log.userId) {
          if (!accessByUser.has(log.userId)) {
            accessByUser.set(log.userId, []);
          }
          accessByUser.get(log.userId)!.push(log);
        }
      });

      accessByUser.forEach((userLogs, userId) => {
        if (userLogs.length >= 100) {
          anomalies.push({
            type: 'excessive_data_access',
            description: `User ${userId} accessed data ${userLogs.length} times in the last hour`,
            severity: 'high',
            affectedUsers: [userId],
            timestamp: new Date()
          });
        }
      });

      // Detect geographic anomalies
      const loginLogs = logs.filter(log => 
        log.action === AuditAction.LOGIN && log.status === 'success'
      );

      const loginsByUser = new Map<string, AuditLog[]>();
      loginLogs.forEach(log => {
        if (log.userId) {
          if (!loginsByUser.has(log.userId)) {
            loginsByUser.set(log.userId, []);
          }
          loginsByUser.get(log.userId)!.push(log);
        }
      });

      loginsByUser.forEach((userLogs, userId) => {
        if (userLogs.length >= 2) {
          const uniqueCountries = new Set(
            userLogs.map(log => this.extractCountryFromIP(log.ipAddress))
          );
          
          if (uniqueCountries.size >= 2) {
            anomalies.push({
              type: 'geographic_anomaly',
              description: `User ${userId} logged in from ${uniqueCountries.size} different countries`,
              severity: 'medium',
              affectedUsers: [userId],
              timestamp: new Date()
            });
          }
        }
      });

      return { anomalies };
    } catch (error) {
      console.error('Error detecting anomalies:', error);
      return { anomalies: [] };
    }
  }

  /**
   * Start batch processor for efficient log storage
   */
  private startBatchProcessor(): void {
    setInterval(async () => {
      if (this.logQueue.length > 0) {
        await this.flushLogs();
      }
    }, this.flushInterval);
  }

  /**
   * Flush queued logs to Redis
   */
  private async flushLogs(): Promise<void> {
    if (this.logQueue.length === 0) return;

    try {
      const logsToFlush = this.logQueue.splice(0, this.batchSize);
      const pipeline = this.redis.pipeline();

      logsToFlush.forEach(log => {
        const key = `audit:${log.timestamp.getTime()}:${log.id}`;
        // Store with 90-day expiry for compliance
        pipeline.setex(key, 90 * 24 * 60 * 60, JSON.stringify(log));
      });

      await pipeline.exec();
    } catch (error) {
      console.error('Error flushing audit logs:', error);
      // Re-add logs to queue for retry
      this.logQueue.unshift(...this.logQueue);
    }
  }

  /**
   * Generate unique log ID
   */
  private generateLogId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Convert logs to CSV format
   */
  private convertToCSV(logs: AuditLog[]): string {
    if (logs.length === 0) return '';

    const headers = [
      'ID', 'Timestamp', 'User ID', 'Action', 'Resource', 'Resource ID',
      'IP Address', 'User Agent', 'Severity', 'Status', 'Details'
    ];

    const csvRows = [headers.join(',')];

    logs.forEach(log => {
      const row = [
        log.id,
        log.timestamp.toISOString(),
        log.userId || '',
        log.action,
        log.resource,
        log.resourceId || '',
        log.ipAddress,
        `"${log.userAgent}"`,
        log.severity,
        log.status,
        `"${JSON.stringify(log.details)}"`
      ];
      csvRows.push(row.join(','));
    });

    return csvRows.join('\n');
  }

  /**
   * Extract country from IP address (simplified)
   */
  private extractCountryFromIP(ipAddress: string): string {
    // In a real implementation, use a GeoIP service
    // This is a simplified version for demonstration
    if (ipAddress.startsWith('127.') || ipAddress.startsWith('192.168.')) {
      return 'Local';
    }
    return 'Unknown';
  }

  /**
   * Clean up old audit logs
   */
  async cleanupOldLogs(retentionDays: number = 90): Promise<void> {
    try {
      const cutoffTime = Date.now() - (retentionDays * 24 * 60 * 60 * 1000);
      const pattern = 'audit:*';
      const keys = await this.redis.keys(pattern);
      
      let deletedCount = 0;
      const pipeline = this.redis.pipeline();

      for (const key of keys) {
        const timestamp = parseInt(key.split(':')[1]);
        if (timestamp < cutoffTime) {
          pipeline.del(key);
          deletedCount++;
        }
      }

      if (deletedCount > 0) {
        await pipeline.exec();
        console.log(`Cleaned up ${deletedCount} old audit logs`);
      }
    } catch (error) {
      console.error('Error cleaning up old audit logs:', error);
    }
  }
}
