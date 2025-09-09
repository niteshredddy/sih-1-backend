import { Client } from '@elastic/elasticsearch';
import Redis from 'ioredis';
import { CollegeDataService } from './collegeDataService';
import { RealTimeSyncService } from './realTimeSyncService';
import { ExportService } from './exportService';

export interface DashboardStats {
  totalColleges: number;
  collegesByType: Record<string, number>;
  collegesByDistrict: Record<string, number>;
  collegesByStatus: Record<string, number>;
  recentlyAdded: number;
  pendingVerification: number;
  qualityScoreDistribution: Record<string, number>;
  complianceStats: {
    ugcCompliant: number;
    aicteCompliant: number;
    naacAccredited: number;
  };
  syncStats: Record<string, any>;
  systemHealth: {
    elasticsearch: boolean;
    redis: boolean;
    apiStatus: string;
  };
}

export interface ActivityLog {
  id: string;
  timestamp: Date;
  action: string;
  resource: string;
  userId?: string;
  details: any;
  ipAddress?: string;
}

export interface AnalyticsData {
  searchQueries: {
    topQueries: Array<{ query: string; count: number }>;
    totalSearches: number;
    avgResponseTime: number;
  };
  userActivity: {
    activeUsers: number;
    totalSessions: number;
    avgSessionDuration: number;
  };
  dataQuality: {
    averageQualityScore: number;
    recordsNeedingReview: number;
    duplicateRecords: number;
  };
  performance: {
    apiResponseTime: number;
    errorRate: number;
    uptime: number;
  };
}

export class AdminDashboardService {
  private elasticsearch: Client;
  private redis: Redis;
  private collegeDataService: CollegeDataService;
  private realTimeSyncService: RealTimeSyncService;
  private exportService: ExportService;

  constructor(elasticsearch: Client, redis: Redis) {
    this.elasticsearch = elasticsearch;
    this.redis = redis;
    this.collegeDataService = new CollegeDataService(elasticsearch, redis);
    this.realTimeSyncService = new RealTimeSyncService(elasticsearch, redis);
    this.exportService = new ExportService(elasticsearch, redis);
  }

  // Get comprehensive dashboard statistics
  async getDashboardStats(): Promise<DashboardStats> {
    try {
      const [
        totalStats,
        typeStats,
        districtStats,
        statusStats,
        recentStats,
        pendingStats,
        qualityStats,
        complianceStats,
        syncStats,
        healthStats
      ] = await Promise.all([
        this.getTotalColleges(),
        this.getCollegesByType(),
        this.getCollegesByDistrict(),
        this.getCollegesByStatus(),
        this.getRecentlyAddedCount(),
        this.getPendingVerificationCount(),
        this.getQualityScoreDistribution(),
        this.getComplianceStats(),
        this.realTimeSyncService.getSyncStatus(),
        this.getSystemHealth()
      ]);

      return {
        totalColleges: totalStats,
        collegesByType: typeStats,
        collegesByDistrict: districtStats,
        collegesByStatus: statusStats,
        recentlyAdded: recentStats,
        pendingVerification: pendingStats,
        qualityScoreDistribution: qualityStats,
        complianceStats,
        syncStats,
        systemHealth: healthStats
      };
    } catch (error) {
      console.error('Error getting dashboard stats:', error);
      throw error;
    }
  }

  // Get analytics data
  async getAnalyticsData(timeRange: string = '7d'): Promise<AnalyticsData> {
    try {
      const [
        searchAnalytics,
        userAnalytics,
        qualityAnalytics,
        performanceAnalytics
      ] = await Promise.all([
        this.getSearchAnalytics(timeRange),
        this.getUserAnalytics(timeRange),
        this.getDataQualityAnalytics(),
        this.getPerformanceAnalytics(timeRange)
      ]);

      return {
        searchQueries: searchAnalytics,
        userActivity: userAnalytics,
        dataQuality: qualityAnalytics,
        performance: performanceAnalytics
      };
    } catch (error) {
      console.error('Error getting analytics data:', error);
      throw error;
    }
  }

  // Get activity logs
  async getActivityLogs(
    limit: number = 100,
    offset: number = 0,
    filters?: {
      action?: string;
      resource?: string;
      userId?: string;
      dateRange?: { start: Date; end: Date };
    }
  ): Promise<{ logs: ActivityLog[]; total: number }> {
    try {
      const query: any = {
        index: 'activity_logs',
        body: {
          query: {
            bool: {
              must: []
            }
          },
          sort: [{ timestamp: { order: 'desc' } }],
          from: offset,
          size: limit
        }
      };

      // Apply filters
      if (filters) {
        if (filters.action) {
          query.body.query.bool.must.push({
            term: { action: filters.action }
          });
        }

        if (filters.resource) {
          query.body.query.bool.must.push({
            term: { resource: filters.resource }
          });
        }

        if (filters.userId) {
          query.body.query.bool.must.push({
            term: { userId: filters.userId }
          });
        }

        if (filters.dateRange) {
          query.body.query.bool.must.push({
            range: {
              timestamp: {
                gte: filters.dateRange.start.toISOString(),
                lte: filters.dateRange.end.toISOString()
              }
            }
          });
        }
      }

      const response = await this.elasticsearch.search(query);
      
      const logs: ActivityLog[] = response.body.hits.hits.map((hit: any) => ({
        id: hit._id,
        ...hit._source
      }));

      return {
        logs,
        total: response.body.hits.total.value
      };
    } catch (error) {
      console.error('Error getting activity logs:', error);
      return { logs: [], total: 0 };
    }
  }

  // Log activity
  async logActivity(activity: Omit<ActivityLog, 'id' | 'timestamp'>): Promise<void> {
    try {
      const log: ActivityLog = {
        id: `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        timestamp: new Date(),
        ...activity
      };

      await this.elasticsearch.index({
        index: 'activity_logs',
        body: log
      });

      // Also store in Redis for quick access
      await this.redis.lpush('recent_activities', JSON.stringify(log));
      await this.redis.ltrim('recent_activities', 0, 999); // Keep last 1000 activities
    } catch (error) {
      console.error('Error logging activity:', error);
    }
  }

  // Private helper methods
  private async getTotalColleges(): Promise<number> {
    try {
      const response = await this.elasticsearch.count({
        index: 'colleges'
      });
      return response.body.count;
    } catch (error) {
      console.error('Error getting total colleges:', error);
      return 0;
    }
  }

  private async getCollegesByType(): Promise<Record<string, number>> {
    try {
      const response = await this.elasticsearch.search({
        index: 'colleges',
        body: {
          size: 0,
          aggs: {
            types: {
              terms: {
                field: 'type.keyword',
                size: 10
              }
            }
          }
        }
      });

      const buckets = response.body.aggregations.types.buckets;
      const result: Record<string, number> = {};
      
      buckets.forEach((bucket: any) => {
        result[bucket.key] = bucket.doc_count;
      });

      return result;
    } catch (error) {
      console.error('Error getting colleges by type:', error);
      return {};
    }
  }

  private async getCollegesByDistrict(): Promise<Record<string, number>> {
    try {
      const response = await this.elasticsearch.search({
        index: 'colleges',
        body: {
          size: 0,
          aggs: {
            districts: {
              terms: {
                field: 'location.district.keyword',
                size: 20
              }
            }
          }
        }
      });

      const buckets = response.body.aggregations.districts.buckets;
      const result: Record<string, number> = {};
      
      buckets.forEach((bucket: any) => {
        result[bucket.key] = bucket.doc_count;
      });

      return result;
    } catch (error) {
      console.error('Error getting colleges by district:', error);
      return {};
    }
  }

  private async getCollegesByStatus(): Promise<Record<string, number>> {
    try {
      const response = await this.elasticsearch.search({
        index: 'colleges',
        body: {
          size: 0,
          aggs: {
            statuses: {
              terms: {
                field: 'status.keyword',
                size: 10
              }
            }
          }
        }
      });

      const buckets = response.body.aggregations.statuses.buckets;
      const result: Record<string, number> = {};
      
      buckets.forEach((bucket: any) => {
        result[bucket.key] = bucket.doc_count;
      });

      return result;
    } catch (error) {
      console.error('Error getting colleges by status:', error);
      return {};
    }
  }

  private async getRecentlyAddedCount(): Promise<number> {
    try {
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

      const response = await this.elasticsearch.count({
        index: 'colleges',
        body: {
          query: {
            range: {
              'metadata.createdAt': {
                gte: sevenDaysAgo.toISOString()
              }
            }
          }
        }
      });

      return response.body.count;
    } catch (error) {
      console.error('Error getting recently added count:', error);
      return 0;
    }
  }

  private async getPendingVerificationCount(): Promise<number> {
    try {
      const response = await this.elasticsearch.count({
        index: 'colleges',
        body: {
          query: {
            term: {
              'metadata.verificationStatus.keyword': 'pending'
            }
          }
        }
      });

      return response.body.count;
    } catch (error) {
      console.error('Error getting pending verification count:', error);
      return 0;
    }
  }

  private async getQualityScoreDistribution(): Promise<Record<string, number>> {
    try {
      const response = await this.elasticsearch.search({
        index: 'colleges',
        body: {
          size: 0,
          aggs: {
            quality_ranges: {
              range: {
                field: 'metadata.qualityScore',
                ranges: [
                  { key: 'Excellent (90-100)', from: 90, to: 100 },
                  { key: 'Good (70-89)', from: 70, to: 90 },
                  { key: 'Average (50-69)', from: 50, to: 70 },
                  { key: 'Poor (0-49)', from: 0, to: 50 }
                ]
              }
            }
          }
        }
      });

      const buckets = response.body.aggregations.quality_ranges.buckets;
      const result: Record<string, number> = {};
      
      buckets.forEach((bucket: any) => {
        result[bucket.key] = bucket.doc_count;
      });

      return result;
    } catch (error) {
      console.error('Error getting quality score distribution:', error);
      return {};
    }
  }

  private async getComplianceStats(): Promise<{
    ugcCompliant: number;
    aicteCompliant: number;
    naacAccredited: number;
  }> {
    try {
      const [ugcResponse, aicteResponse, naacResponse] = await Promise.all([
        this.elasticsearch.count({
          index: 'colleges',
          body: {
            query: { term: { 'governmentData.complianceStatus.ugc': true } }
          }
        }),
        this.elasticsearch.count({
          index: 'colleges',
          body: {
            query: { term: { 'governmentData.complianceStatus.aicte': true } }
          }
        }),
        this.elasticsearch.count({
          index: 'colleges',
          body: {
            query: { term: { 'governmentData.complianceStatus.naac': true } }
          }
        })
      ]);

      return {
        ugcCompliant: ugcResponse.body.count,
        aicteCompliant: aicteResponse.body.count,
        naacAccredited: naacResponse.body.count
      };
    } catch (error) {
      console.error('Error getting compliance stats:', error);
      return {
        ugcCompliant: 0,
        aicteCompliant: 0,
        naacAccredited: 0
      };
    }
  }

  private async getSystemHealth(): Promise<{
    elasticsearch: boolean;
    redis: boolean;
    apiStatus: string;
  }> {
    try {
      const [esHealth, redisHealth] = await Promise.all([
        this.checkElasticsearchHealth(),
        this.checkRedisHealth()
      ]);

      const apiStatus = esHealth && redisHealth ? 'healthy' : 'degraded';

      return {
        elasticsearch: esHealth,
        redis: redisHealth,
        apiStatus
      };
    } catch (error) {
      console.error('Error getting system health:', error);
      return {
        elasticsearch: false,
        redis: false,
        apiStatus: 'unhealthy'
      };
    }
  }

  private async checkElasticsearchHealth(): Promise<boolean> {
    try {
      const response = await this.elasticsearch.cluster.health();
      return response.body.status !== 'red';
    } catch (error) {
      return false;
    }
  }

  private async checkRedisHealth(): Promise<boolean> {
    try {
      const response = await this.redis.ping();
      return response === 'PONG';
    } catch (error) {
      return false;
    }
  }

  private async getSearchAnalytics(timeRange: string): Promise<{
    topQueries: Array<{ query: string; count: number }>;
    totalSearches: number;
    avgResponseTime: number;
  }> {
    try {
      // Get search analytics from Redis
      const searchData = await this.redis.hgetall(`search_analytics:${timeRange}`);
      
      const topQueries = Object.entries(searchData)
        .filter(([key]) => key.startsWith('query:'))
        .map(([key, value]) => ({
          query: key.replace('query:', ''),
          count: parseInt(value)
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10);

      const totalSearches = parseInt(searchData.total_searches || '0');
      const avgResponseTime = parseFloat(searchData.avg_response_time || '0');

      return {
        topQueries,
        totalSearches,
        avgResponseTime
      };
    } catch (error) {
      console.error('Error getting search analytics:', error);
      return {
        topQueries: [],
        totalSearches: 0,
        avgResponseTime: 0
      };
    }
  }

  private async getUserAnalytics(timeRange: string): Promise<{
    activeUsers: number;
    totalSessions: number;
    avgSessionDuration: number;
  }> {
    try {
      const userData = await this.redis.hgetall(`user_analytics:${timeRange}`);
      
      return {
        activeUsers: parseInt(userData.active_users || '0'),
        totalSessions: parseInt(userData.total_sessions || '0'),
        avgSessionDuration: parseFloat(userData.avg_session_duration || '0')
      };
    } catch (error) {
      console.error('Error getting user analytics:', error);
      return {
        activeUsers: 0,
        totalSessions: 0,
        avgSessionDuration: 0
      };
    }
  }

  private async getDataQualityAnalytics(): Promise<{
    averageQualityScore: number;
    recordsNeedingReview: number;
    duplicateRecords: number;
  }> {
    try {
      const [avgResponse, reviewResponse, duplicateResponse] = await Promise.all([
        this.elasticsearch.search({
          index: 'colleges',
          body: {
            size: 0,
            aggs: {
              avg_quality: {
                avg: {
                  field: 'metadata.qualityScore'
                }
              }
            }
          }
        }),
        this.elasticsearch.count({
          index: 'colleges',
          body: {
            query: {
              term: {
                'metadata.verificationStatus.keyword': 'needs_review'
              }
            }
          }
        }),
        this.redis.get('duplicate_records_count')
      ]);

      return {
        averageQualityScore: Math.round(avgResponse.body.aggregations.avg_quality.value || 0),
        recordsNeedingReview: reviewResponse.body.count,
        duplicateRecords: parseInt(duplicateResponse || '0')
      };
    } catch (error) {
      console.error('Error getting data quality analytics:', error);
      return {
        averageQualityScore: 0,
        recordsNeedingReview: 0,
        duplicateRecords: 0
      };
    }
  }

  private async getPerformanceAnalytics(timeRange: string): Promise<{
    apiResponseTime: number;
    errorRate: number;
    uptime: number;
  }> {
    try {
      const perfData = await this.redis.hgetall(`performance_analytics:${timeRange}`);
      
      return {
        apiResponseTime: parseFloat(perfData.api_response_time || '0'),
        errorRate: parseFloat(perfData.error_rate || '0'),
        uptime: parseFloat(perfData.uptime || '100')
      };
    } catch (error) {
      console.error('Error getting performance analytics:', error);
      return {
        apiResponseTime: 0,
        errorRate: 0,
        uptime: 100
      };
    }
  }

  // Data management operations
  async bulkUpdateColleges(updates: Array<{ id: string; data: any }>): Promise<{
    successful: number;
    failed: number;
    errors: any[];
  }> {
    try {
      const results = {
        successful: 0,
        failed: 0,
        errors: [] as any[]
      };

      for (const update of updates) {
        try {
          await this.collegeDataService.updateCollege(update.id, update.data);
          results.successful++;
          
          // Log activity
          await this.logActivity({
            action: 'bulk_update',
            resource: 'college',
            details: { collegeId: update.id, fields: Object.keys(update.data) }
          });
        } catch (error) {
          results.failed++;
          results.errors.push({
            id: update.id,
            error: error.message
          });
        }
      }

      return results;
    } catch (error) {
      console.error('Error in bulk update:', error);
      throw error;
    }
  }

  async deleteColleges(ids: string[]): Promise<{
    successful: number;
    failed: number;
    errors: any[];
  }> {
    try {
      const results = {
        successful: 0,
        failed: 0,
        errors: [] as any[]
      };

      for (const id of ids) {
        try {
          await this.collegeDataService.deleteCollege(id);
          results.successful++;
          
          // Log activity
          await this.logActivity({
            action: 'delete',
            resource: 'college',
            details: { collegeId: id }
          });
        } catch (error) {
          results.failed++;
          results.errors.push({
            id,
            error: error.message
          });
        }
      }

      return results;
    } catch (error) {
      console.error('Error in bulk delete:', error);
      throw error;
    }
  }
}
