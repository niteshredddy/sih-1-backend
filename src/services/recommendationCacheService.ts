import Redis from 'ioredis';
import { 
  RecommendationRequest, 
  RecommendationResponse, 
  CacheConfig,
  CacheMetrics,
  CacheEntry
} from '../types/recommendation';

export class RecommendationCacheService {
  private redis: Redis;
  private cacheConfig: CacheConfig;
  private metrics: CacheMetrics;

  constructor(redis: Redis) {
    this.redis = redis;
    this.cacheConfig = {
      ttl: {
        recommendations: 3600, // 1 hour
        userProfile: 86400, // 24 hours
        courseMetadata: 604800, // 1 week
        mlModel: 259200, // 3 days
        analytics: 1800 // 30 minutes
      },
      maxSize: {
        recommendations: 10000,
        userProfile: 50000,
        courseMetadata: 100000,
        mlModel: 1000,
        analytics: 5000
      },
      compressionEnabled: true,
      prefetchEnabled: true
    };
    this.metrics = {
      hits: 0,
      misses: 0,
      evictions: 0,
      memoryUsage: 0,
      avgResponseTime: 0
    };
  }

  // Cache recommendation results
  async cacheRecommendations(
    userId: string,
    request: RecommendationRequest,
    response: RecommendationResponse
  ): Promise<void> {
    try {
      const key = this.generateRecommendationKey(userId, request);
      const entry: CacheEntry = {
        data: response,
        timestamp: Date.now(),
        ttl: this.cacheConfig.ttl.recommendations,
        metadata: {
          userId,
          algorithm: request.algorithm,
          filters: request.filters
        }
      };

      const compressed = this.cacheConfig.compressionEnabled 
        ? this.compressData(entry) 
        : JSON.stringify(entry);

      await this.redis.setex(
        key, 
        this.cacheConfig.ttl.recommendations, 
        compressed
      );

      // Update cache size tracking
      await this.updateCacheSize('recommendations', 1);
      
    } catch (error) {
      console.error('Error caching recommendations:', error);
    }
  }

  // Retrieve cached recommendations
  async getCachedRecommendations(
    userId: string,
    request: RecommendationRequest
  ): Promise<RecommendationResponse | null> {
    try {
      const startTime = Date.now();
      const key = this.generateRecommendationKey(userId, request);
      const cached = await this.redis.get(key);

      if (!cached) {
        this.metrics.misses++;
        return null;
      }

      const entry: CacheEntry = this.cacheConfig.compressionEnabled
        ? this.decompressData(cached)
        : JSON.parse(cached);

      // Check if cache entry is still valid
      if (this.isCacheEntryValid(entry)) {
        this.metrics.hits++;
        this.updateResponseTime(Date.now() - startTime);
        return entry.data as RecommendationResponse;
      } else {
        // Remove expired entry
        await this.redis.del(key);
        this.metrics.misses++;
        return null;
      }
    } catch (error) {
      console.error('Error retrieving cached recommendations:', error);
      this.metrics.misses++;
      return null;
    }
  }

  // Cache user profile data
  async cacheUserProfile(userId: string, profile: any): Promise<void> {
    try {
      const key = `user_profile:${userId}`;
      const entry: CacheEntry = {
        data: profile,
        timestamp: Date.now(),
        ttl: this.cacheConfig.ttl.userProfile,
        metadata: { userId }
      };

      await this.redis.setex(
        key,
        this.cacheConfig.ttl.userProfile,
        JSON.stringify(entry)
      );

      await this.updateCacheSize('userProfile', 1);
    } catch (error) {
      console.error('Error caching user profile:', error);
    }
  }

  // Retrieve cached user profile
  async getCachedUserProfile(userId: string): Promise<any | null> {
    try {
      const key = `user_profile:${userId}`;
      const cached = await this.redis.get(key);

      if (!cached) return null;

      const entry: CacheEntry = JSON.parse(cached);
      return this.isCacheEntryValid(entry) ? entry.data : null;
    } catch (error) {
      console.error('Error retrieving cached user profile:', error);
      return null;
    }
  }

  // Batch cache operations
  async batchCache(operations: Array<{
    key: string;
    data: any;
    ttl: number;
  }>): Promise<void> {
    try {
      const pipeline = this.redis.pipeline();

      for (const op of operations) {
        const entry: CacheEntry = {
          data: op.data,
          timestamp: Date.now(),
          ttl: op.ttl,
          metadata: {}
        };

        pipeline.setex(op.key, op.ttl, JSON.stringify(entry));
      }

      await pipeline.exec();
    } catch (error) {
      console.error('Error in batch cache operation:', error);
    }
  }

  // Invalidate cache by pattern
  async invalidateCache(pattern: string): Promise<number> {
    try {
      const keys = await this.redis.keys(pattern);
      if (keys.length === 0) return 0;

      const deleted = await this.redis.del(...keys);
      this.metrics.evictions += deleted;
      return deleted;
    } catch (error) {
      console.error('Error invalidating cache:', error);
      return 0;
    }
  }

  // Invalidate user-specific cache
  async invalidateUserCache(userId: string): Promise<void> {
    try {
      await Promise.all([
        this.invalidateCache(`rec:${userId}:*`),
        this.invalidateCache(`user_profile:${userId}`),
        this.invalidateCache(`analytics:${userId}:*`)
      ]);
    } catch (error) {
      console.error('Error invalidating user cache:', error);
    }
  }

  // Prefetch recommendations for active users
  async prefetchRecommendations(userIds: string[]): Promise<void> {
    if (!this.cacheConfig.prefetchEnabled) return;

    try {
      const prefetchPromises = userIds.map(async (userId) => {
        // Prefetch common recommendation scenarios
        const commonRequests: RecommendationRequest[] = [
          {
            userId,
            algorithm: 'ensemble',
            count: 10,
            filters: {},
            context: { source: 'prefetch' }
          },
          {
            userId,
            algorithm: 'collaborative',
            count: 5,
            filters: {},
            context: { source: 'prefetch' }
          }
        ];

        // Note: In real implementation, you'd call the recommendation service
        // This is a placeholder for the prefetch logic
        for (const request of commonRequests) {
          const key = this.generateRecommendationKey(userId, request);
          const exists = await this.redis.exists(key);
          if (!exists) {
            // Trigger recommendation generation and caching
            // This would typically call your recommendation service
          }
        }
      });

      await Promise.all(prefetchPromises);
    } catch (error) {
      console.error('Error prefetching recommendations:', error);
    }
  }

  // Get cache metrics
  async getCacheMetrics(): Promise<CacheMetrics> {
    try {
      const memoryInfo = await this.redis.memory('usage');
      this.metrics.memoryUsage = memoryInfo || 0;

      return {
        ...this.metrics,
        hitRate: this.metrics.hits / (this.metrics.hits + this.metrics.misses) || 0
      };
    } catch (error) {
      console.error('Error getting cache metrics:', error);
      return this.metrics;
    }
  }

  // Cache warming for popular content
  async warmCache(): Promise<void> {
    try {
      // Get popular courses and users for cache warming
      const popularCourses = await this.getPopularCourses();
      const activeUsers = await this.getActiveUsers();

      // Warm course metadata cache
      for (const course of popularCourses) {
        const key = `course_metadata:${course.id}`;
        await this.redis.setex(
          key,
          this.cacheConfig.ttl.courseMetadata,
          JSON.stringify(course)
        );
      }

      // Prefetch recommendations for active users
      await this.prefetchRecommendations(activeUsers.map(u => u.id));

    } catch (error) {
      console.error('Error warming cache:', error);
    }
  }

  // Private helper methods
  private generateRecommendationKey(
    userId: string, 
    request: RecommendationRequest
  ): string {
    const hash = this.hashRequest(request);
    return `rec:${userId}:${hash}`;
  }

  private hashRequest(request: RecommendationRequest): string {
    const normalized = {
      algorithm: request.algorithm,
      count: request.count,
      filters: request.filters,
      // Exclude timestamp and other volatile fields
    };
    return Buffer.from(JSON.stringify(normalized)).toString('base64');
  }

  private isCacheEntryValid(entry: CacheEntry): boolean {
    const age = Date.now() - entry.timestamp;
    return age < (entry.ttl * 1000);
  }

  private compressData(data: any): string {
    // Simple compression using JSON stringify
    // In production, consider using actual compression libraries
    return JSON.stringify(data);
  }

  private decompressData(data: string): any {
    return JSON.parse(data);
  }

  private async updateCacheSize(type: string, delta: number): Promise<void> {
    const key = `cache_size:${type}`;
    await this.redis.incrby(key, delta);
  }

  private updateResponseTime(responseTime: number): void {
    this.metrics.avgResponseTime = 
      (this.metrics.avgResponseTime + responseTime) / 2;
  }

  private async getPopularCourses(): Promise<any[]> {
    // Placeholder - implement based on your analytics
    return [];
  }

  private async getActiveUsers(): Promise<any[]> {
    // Placeholder - implement based on your user activity data
    return [];
  }

  // Cleanup expired entries
  async cleanupExpiredEntries(): Promise<void> {
    try {
      const patterns = [
        'rec:*',
        'user_profile:*',
        'course_metadata:*',
        'analytics:*'
      ];

      for (const pattern of patterns) {
        const keys = await this.redis.keys(pattern);
        const pipeline = this.redis.pipeline();

        for (const key of keys) {
          const ttl = await this.redis.ttl(key);
          if (ttl === -1) { // No expiration set
            pipeline.expire(key, this.cacheConfig.ttl.recommendations);
          }
        }

        await pipeline.exec();
      }
    } catch (error) {
      console.error('Error cleaning up expired entries:', error);
    }
  }
}
