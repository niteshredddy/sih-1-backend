import { Redis } from 'ioredis';
import {
  RecommendationAnalytics,
  AnalyticsMetrics,
  AnalyticsBreakdown,
  AnalyticsTrend,
  AnalyticsInsight,
  DateRange,
  TrendDataPoint,
  Recommendation,
  UserProfile
} from '../types/recommendation';

interface PerformanceEvent {
  userId: string;
  recommendationId: string;
  eventType: 'impression' | 'click' | 'conversion' | 'rating' | 'bounce';
  timestamp: Date;
  value: number;
  metadata: Record<string, any>;
}

interface MetricCalculation {
  name: string;
  value: number;
  change: number;
  trend: 'up' | 'down' | 'stable';
}

interface SystemPerformance {
  responseTime: number;
  throughput: number;
  errorRate: number;
  cacheHitRate: number;
  apiCost: number;
  timestamp: Date;
}

export class PerformanceAnalyticsService {
  private redis: Redis;
  private metricsBuffer: PerformanceEvent[] = [];
  private bufferSize = 1000;
  private flushInterval = 30000; // 30 seconds

  constructor(redis: Redis) {
    this.redis = redis;
    this.startMetricsCollection();
  }

  /**
   * Track recommendation performance event
   */
  async trackEvent(event: PerformanceEvent): Promise<void> {
    try {
      // Add to buffer for batch processing
      this.metricsBuffer.push(event);

      // Immediate processing for critical events
      if (event.eventType === 'conversion' || event.eventType === 'rating') {
        await this.processEventImmediate(event);
      }

      // Flush buffer if full
      if (this.metricsBuffer.length >= this.bufferSize) {
        await this.flushMetricsBuffer();
      }
    } catch (error) {
      console.error('Error tracking performance event:', error);
    }
  }

  /**
   * Get comprehensive analytics for a date range
   */
  async getAnalytics(
    userId?: string,
    timeRange: DateRange = this.getDefaultTimeRange()
  ): Promise<RecommendationAnalytics> {
    try {
      const [metrics, breakdowns, trends, insights] = await Promise.all([
        this.calculateMetrics(userId, timeRange),
        this.calculateBreakdowns(userId, timeRange),
        this.calculateTrends(userId, timeRange),
        this.generateInsights(userId, timeRange)
      ]);

      return {
        userId,
        timeRange,
        metrics,
        breakdowns,
        trends,
        insights
      };
    } catch (error) {
      console.error('Error getting analytics:', error);
      return this.getEmptyAnalytics(userId, timeRange);
    }
  }

  /**
   * Get real-time performance metrics
   */
  async getRealTimeMetrics(): Promise<{
    activeUsers: number;
    recommendationsPerSecond: number;
    averageResponseTime: number;
    errorRate: number;
    topAlgorithms: Array<{ algorithm: string; usage: number }>;
  }> {
    try {
      const now = new Date();
      const oneMinuteAgo = new Date(now.getTime() - 60000);

      const [activeUsers, recentEvents, systemMetrics, algorithmStats] = await Promise.all([
        this.getActiveUsers(oneMinuteAgo),
        this.getRecentEvents(oneMinuteAgo),
        this.getSystemMetrics(oneMinuteAgo),
        this.getAlgorithmStats(oneMinuteAgo)
      ]);

      return {
        activeUsers,
        recommendationsPerSecond: recentEvents.length / 60,
        averageResponseTime: systemMetrics.averageResponseTime,
        errorRate: systemMetrics.errorRate,
        topAlgorithms: algorithmStats
      };
    } catch (error) {
      console.error('Error getting real-time metrics:', error);
      return {
        activeUsers: 0,
        recommendationsPerSecond: 0,
        averageResponseTime: 0,
        errorRate: 0,
        topAlgorithms: []
      };
    }
  }

  /**
   * Track system performance metrics
   */
  async trackSystemPerformance(performance: SystemPerformance): Promise<void> {
    try {
      const key = `system_performance:${this.getTimeKey(performance.timestamp)}`;
      
      await this.redis.zadd(
        'system_performance_timeline',
        performance.timestamp.getTime(),
        JSON.stringify(performance)
      );

      // Keep only last 24 hours of system metrics
      const oneDayAgo = new Date(Date.now() - 86400000);
      await this.redis.zremrangebyscore(
        'system_performance_timeline',
        0,
        oneDayAgo.getTime()
      );

      // Update real-time aggregates
      await this.updateSystemAggregates(performance);
    } catch (error) {
      console.error('Error tracking system performance:', error);
    }
  }

  /**
   * Get recommendation success rate by algorithm
   */
  async getAlgorithmPerformance(
    timeRange: DateRange = this.getDefaultTimeRange()
  ): Promise<Array<{
    algorithm: string;
    impressions: number;
    clicks: number;
    conversions: number;
    ctr: number;
    conversionRate: number;
    averageRating: number;
    revenue: number;
  }>> {
    try {
      const algorithms = ['collaborative_filtering', 'content_based', 'hybrid', 'gemini_ai'];
      const performance = [];

      for (const algorithm of algorithms) {
        const stats = await this.getAlgorithmStats(timeRange.start, algorithm);
        performance.push({
          algorithm,
          impressions: stats.impressions,
          clicks: stats.clicks,
          conversions: stats.conversions,
          ctr: stats.impressions > 0 ? stats.clicks / stats.impressions : 0,
          conversionRate: stats.clicks > 0 ? stats.conversions / stats.clicks : 0,
          averageRating: stats.averageRating,
          revenue: stats.revenue
        });
      }

      return performance.sort((a, b) => b.conversionRate - a.conversionRate);
    } catch (error) {
      console.error('Error getting algorithm performance:', error);
      return [];
    }
  }

  /**
   * Generate performance report
   */
  async generatePerformanceReport(
    timeRange: DateRange = this.getDefaultTimeRange()
  ): Promise<{
    summary: AnalyticsMetrics;
    algorithmComparison: any[];
    userSegmentAnalysis: any[];
    recommendations: string[];
    trends: AnalyticsTrend[];
  }> {
    try {
      const [summary, algorithmComparison, userSegments, trends] = await Promise.all([
        this.calculateMetrics(undefined, timeRange),
        this.getAlgorithmPerformance(timeRange),
        this.getUserSegmentAnalysis(timeRange),
        this.calculateTrends(undefined, timeRange)
      ]);

      const recommendations = this.generatePerformanceRecommendations(
        summary,
        algorithmComparison,
        trends
      );

      return {
        summary,
        algorithmComparison,
        userSegmentAnalysis: userSegments,
        recommendations,
        trends
      };
    } catch (error) {
      console.error('Error generating performance report:', error);
      throw new Error('Failed to generate performance report');
    }
  }

  /**
   * Get user engagement metrics
   */
  async getUserEngagementMetrics(
    userId: string,
    timeRange: DateRange = this.getDefaultTimeRange()
  ): Promise<{
    totalRecommendations: number;
    clickedRecommendations: number;
    conversions: number;
    averageRating: number;
    engagementScore: number;
    preferredAlgorithms: string[];
    activityPattern: Array<{ hour: number; activity: number }>;
  }> {
    try {
      const userEvents = await this.getUserEvents(userId, timeRange);
      
      const totalRecommendations = userEvents.filter(e => e.eventType === 'impression').length;
      const clickedRecommendations = userEvents.filter(e => e.eventType === 'click').length;
      const conversions = userEvents.filter(e => e.eventType === 'conversion').length;
      
      const ratings = userEvents.filter(e => e.eventType === 'rating');
      const averageRating = ratings.length > 0 
        ? ratings.reduce((sum, e) => sum + e.value, 0) / ratings.length 
        : 0;

      const engagementScore = this.calculateEngagementScore(userEvents);
      const preferredAlgorithms = this.getPreferredAlgorithms(userEvents);
      const activityPattern = this.getActivityPattern(userEvents);

      return {
        totalRecommendations,
        clickedRecommendations,
        conversions,
        averageRating,
        engagementScore,
        preferredAlgorithms,
        activityPattern
      };
    } catch (error) {
      console.error('Error getting user engagement metrics:', error);
      return {
        totalRecommendations: 0,
        clickedRecommendations: 0,
        conversions: 0,
        averageRating: 0,
        engagementScore: 0,
        preferredAlgorithms: [],
        activityPattern: []
      };
    }
  }

  /**
   * Track recommendation quality metrics
   */
  async trackRecommendationQuality(
    recommendations: Recommendation[],
    userProfile: UserProfile,
    actualInteractions: PerformanceEvent[]
  ): Promise<{
    precision: number;
    recall: number;
    f1Score: number;
    diversity: number;
    novelty: number;
    coverage: number;
  }> {
    try {
      const relevantRecommendations = recommendations.filter(rec => 
        actualInteractions.some(interaction => 
          interaction.recommendationId === rec.id && 
          (interaction.eventType === 'click' || interaction.eventType === 'conversion')
        )
      );

      const precision = recommendations.length > 0 
        ? relevantRecommendations.length / recommendations.length 
        : 0;

      // For recall, we'd need to know all relevant items (difficult to determine)
      const recall = 0.7; // Placeholder - would require more sophisticated calculation

      const f1Score = precision + recall > 0 
        ? (2 * precision * recall) / (precision + recall) 
        : 0;

      const diversity = this.calculateDiversity(recommendations);
      const novelty = this.calculateNovelty(recommendations, userProfile);
      const coverage = this.calculateCoverage(recommendations);

      // Store quality metrics
      await this.storeQualityMetrics({
        timestamp: new Date(),
        precision,
        recall,
        f1Score,
        diversity,
        novelty,
        coverage,
        userId: userProfile.id
      });

      return { precision, recall, f1Score, diversity, novelty, coverage };
    } catch (error) {
      console.error('Error tracking recommendation quality:', error);
      return { precision: 0, recall: 0, f1Score: 0, diversity: 0, novelty: 0, coverage: 0 };
    }
  }

  // Private helper methods

  private async processEventImmediate(event: PerformanceEvent): Promise<void> {
    const key = `events:${this.getDateKey(event.timestamp)}`;
    
    await this.redis.zadd(
      key,
      event.timestamp.getTime(),
      JSON.stringify(event)
    );

    // Set expiry for 30 days
    await this.redis.expire(key, 86400 * 30);

    // Update real-time counters
    await this.updateRealTimeCounters(event);
  }

  private async flushMetricsBuffer(): Promise<void> {
    if (this.metricsBuffer.length === 0) return;

    try {
      const events = [...this.metricsBuffer];
      this.metricsBuffer = [];

      // Group events by date for efficient storage
      const eventsByDate = new Map<string, PerformanceEvent[]>();
      
      for (const event of events) {
        const dateKey = this.getDateKey(event.timestamp);
        if (!eventsByDate.has(dateKey)) {
          eventsByDate.set(dateKey, []);
        }
        eventsByDate.get(dateKey)!.push(event);
      }

      // Store events in batches
      for (const [dateKey, dayEvents] of eventsByDate) {
        const key = `events:${dateKey}`;
        const pipeline = this.redis.pipeline();

        for (const event of dayEvents) {
          pipeline.zadd(key, event.timestamp.getTime(), JSON.stringify(event));
        }

        pipeline.expire(key, 86400 * 30); // 30 days retention
        await pipeline.exec();
      }

      // Update aggregated metrics
      await this.updateAggregatedMetrics(events);
    } catch (error) {
      console.error('Error flushing metrics buffer:', error);
    }
  }

  private async calculateMetrics(
    userId?: string,
    timeRange: DateRange = this.getDefaultTimeRange()
  ): Promise<AnalyticsMetrics> {
    try {
      const events = await this.getEvents(userId, timeRange);
      
      const impressions = events.filter(e => e.eventType === 'impression');
      const clicks = events.filter(e => e.eventType === 'click');
      const conversions = events.filter(e => e.eventType === 'conversion');
      const ratings = events.filter(e => e.eventType === 'rating');

      const totalRecommendations = impressions.length;
      const clickThroughRate = totalRecommendations > 0 ? clicks.length / totalRecommendations : 0;
      const conversionRate = clicks.length > 0 ? conversions.length / clicks.length : 0;
      const engagementRate = (clicks.length + conversions.length) / Math.max(1, totalRecommendations);
      
      const averageRating = ratings.length > 0 
        ? ratings.reduce((sum, e) => sum + e.value, 0) / ratings.length 
        : 0;

      // Calculate revenue (placeholder - would integrate with actual revenue data)
      const revenueGenerated = conversions.reduce((sum, e) => sum + (e.metadata.revenue || 0), 0);
      
      // Calculate cost (from API usage and infrastructure)
      const costData = await this.getCostData(timeRange);
      const costPerRecommendation = totalRecommendations > 0 
        ? costData.totalCost / totalRecommendations 
        : 0;

      const returnOnInvestment = costData.totalCost > 0 
        ? (revenueGenerated - costData.totalCost) / costData.totalCost 
        : 0;

      return {
        totalRecommendations,
        clickThroughRate,
        conversionRate,
        engagementRate,
        averageRating,
        revenueGenerated,
        costPerRecommendation,
        returnOnInvestment
      };
    } catch (error) {
      console.error('Error calculating metrics:', error);
      return this.getEmptyMetrics();
    }
  }

  private async calculateBreakdowns(
    userId?: string,
    timeRange: DateRange = this.getDefaultTimeRange()
  ): Promise<AnalyticsBreakdown[]> {
    try {
      const events = await this.getEvents(userId, timeRange);
      const breakdowns: AnalyticsBreakdown[] = [];

      // Algorithm breakdown
      const algorithmCounts = new Map<string, number>();
      events.forEach(event => {
        const algorithm = event.metadata.algorithm || 'unknown';
        algorithmCounts.set(algorithm, (algorithmCounts.get(algorithm) || 0) + 1);
      });

      breakdowns.push({
        dimension: 'algorithm',
        values: Object.fromEntries(algorithmCounts)
      });

      // Time of day breakdown
      const hourCounts = new Map<string, number>();
      events.forEach(event => {
        const hour = event.timestamp.getHours().toString();
        hourCounts.set(hour, (hourCounts.get(hour) || 0) + 1);
      });

      breakdowns.push({
        dimension: 'hour_of_day',
        values: Object.fromEntries(hourCounts)
      });

      // Device type breakdown
      const deviceCounts = new Map<string, number>();
      events.forEach(event => {
        const device = event.metadata.deviceType || 'unknown';
        deviceCounts.set(device, (deviceCounts.get(device) || 0) + 1);
      });

      breakdowns.push({
        dimension: 'device_type',
        values: Object.fromEntries(deviceCounts)
      });

      return breakdowns;
    } catch (error) {
      console.error('Error calculating breakdowns:', error);
      return [];
    }
  }

  private async calculateTrends(
    userId?: string,
    timeRange: DateRange = this.getDefaultTimeRange()
  ): Promise<AnalyticsTrend[]> {
    try {
      const events = await this.getEvents(userId, timeRange);
      const trends: AnalyticsTrend[] = [];

      // Group events by time granularity
      const timeGroups = this.groupEventsByTime(events, timeRange.granularity);

      // Calculate CTR trend
      const ctrDataPoints: TrendDataPoint[] = [];
      for (const [timestamp, groupEvents] of timeGroups) {
        const impressions = groupEvents.filter(e => e.eventType === 'impression').length;
        const clicks = groupEvents.filter(e => e.eventType === 'click').length;
        const ctr = impressions > 0 ? clicks / impressions : 0;
        
        ctrDataPoints.push({
          timestamp: new Date(timestamp),
          value: ctr
        });
      }

      if (ctrDataPoints.length > 1) {
        const ctrTrend = this.calculateTrendDirection(ctrDataPoints);
        trends.push({
          metric: 'click_through_rate',
          dataPoints: ctrDataPoints,
          trend: ctrTrend.direction,
          changePercentage: ctrTrend.changePercentage
        });
      }

      // Calculate conversion rate trend
      const conversionDataPoints: TrendDataPoint[] = [];
      for (const [timestamp, groupEvents] of timeGroups) {
        const clicks = groupEvents.filter(e => e.eventType === 'click').length;
        const conversions = groupEvents.filter(e => e.eventType === 'conversion').length;
        const conversionRate = clicks > 0 ? conversions / clicks : 0;
        
        conversionDataPoints.push({
          timestamp: new Date(timestamp),
          value: conversionRate
        });
      }

      if (conversionDataPoints.length > 1) {
        const conversionTrend = this.calculateTrendDirection(conversionDataPoints);
        trends.push({
          metric: 'conversion_rate',
          dataPoints: conversionDataPoints,
          trend: conversionTrend.direction,
          changePercentage: conversionTrend.changePercentage
        });
      }

      return trends;
    } catch (error) {
      console.error('Error calculating trends:', error);
      return [];
    }
  }

  private async generateInsights(
    userId?: string,
    timeRange: DateRange = this.getDefaultTimeRange()
  ): Promise<AnalyticsInsight[]> {
    try {
      const insights: AnalyticsInsight[] = [];
      const metrics = await this.calculateMetrics(userId, timeRange);
      const trends = await this.calculateTrends(userId, timeRange);

      // Low CTR insight
      if (metrics.clickThroughRate < 0.05) {
        insights.push({
          type: 'issue',
          title: 'Low Click-Through Rate',
          description: `CTR is ${(metrics.clickThroughRate * 100).toFixed(2)}%, which is below the recommended 5% threshold.`,
          impact: 'high',
          actionable: true,
          recommendations: [
            'Review recommendation relevance algorithms',
            'Improve recommendation presentation and UI',
            'A/B test different recommendation layouts',
            'Analyze user feedback for recommendation quality'
          ]
        });
      }

      // Declining trend insight
      const ctrTrend = trends.find(t => t.metric === 'click_through_rate');
      if (ctrTrend && ctrTrend.trend === 'decreasing' && Math.abs(ctrTrend.changePercentage) > 10) {
        insights.push({
          type: 'trend',
          title: 'Declining Click-Through Rate',
          description: `CTR has decreased by ${Math.abs(ctrTrend.changePercentage).toFixed(1)}% over the selected period.`,
          impact: 'medium',
          actionable: true,
          recommendations: [
            'Investigate recent algorithm changes',
            'Check for data quality issues',
            'Review user behavior patterns',
            'Consider refreshing recommendation models'
          ]
        });
      }

      // High performance insight
      if (metrics.conversionRate > 0.15) {
        insights.push({
          type: 'opportunity',
          title: 'High Conversion Performance',
          description: `Conversion rate of ${(metrics.conversionRate * 100).toFixed(2)}% is excellent. Consider scaling successful strategies.`,
          impact: 'high',
          actionable: true,
          recommendations: [
            'Analyze top-performing recommendation patterns',
            'Scale successful algorithms to more users',
            'Document best practices for future reference',
            'Consider increasing recommendation frequency'
          ]
        });
      }

      // Cost efficiency insight
      if (metrics.returnOnInvestment < 0) {
        insights.push({
          type: 'issue',
          title: 'Negative ROI',
          description: `Current ROI is ${(metrics.returnOnInvestment * 100).toFixed(1)}%. Costs exceed revenue generation.`,
          impact: 'high',
          actionable: true,
          recommendations: [
            'Optimize API usage and reduce costs',
            'Focus on higher-converting recommendation types',
            'Improve recommendation precision to reduce waste',
            'Review pricing strategy for recommended items'
          ]
        });
      }

      return insights;
    } catch (error) {
      console.error('Error generating insights:', error);
      return [];
    }
  }

  // Additional helper methods for calculations and data processing

  private startMetricsCollection(): void {
    // Flush buffer periodically
    setInterval(() => {
      this.flushMetricsBuffer();
    }, this.flushInterval);

    // Cleanup old data periodically
    setInterval(() => {
      this.cleanupOldData();
    }, 3600000); // Every hour
  }

  private getDefaultTimeRange(): DateRange {
    const end = new Date();
    const start = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000); // Last 7 days
    
    return {
      start,
      end,
      granularity: 'day'
    };
  }

  private getDateKey(date: Date): string {
    return date.toISOString().split('T')[0];
  }

  private getTimeKey(date: Date): string {
    return `${date.getHours()}:${Math.floor(date.getMinutes() / 15) * 15}`;
  }

  private async getEvents(userId?: string, timeRange: DateRange = this.getDefaultTimeRange()): Promise<PerformanceEvent[]> {
    // Implementation would fetch events from Redis based on time range and user
    return []; // Placeholder
  }

  private getEmptyAnalytics(userId?: string, timeRange: DateRange = this.getDefaultTimeRange()): RecommendationAnalytics {
    return {
      userId,
      timeRange,
      metrics: this.getEmptyMetrics(),
      breakdowns: [],
      trends: [],
      insights: []
    };
  }

  private getEmptyMetrics(): AnalyticsMetrics {
    return {
      totalRecommendations: 0,
      clickThroughRate: 0,
      conversionRate: 0,
      engagementRate: 0,
      averageRating: 0,
      revenueGenerated: 0,
      costPerRecommendation: 0,
      returnOnInvestment: 0
    };
  }

  // Placeholder methods for additional functionality
  private async updateRealTimeCounters(event: PerformanceEvent): Promise<void> {}
  private async updateAggregatedMetrics(events: PerformanceEvent[]): Promise<void> {}
  private async updateSystemAggregates(performance: SystemPerformance): Promise<void> {}
  private async getActiveUsers(since: Date): Promise<number> { return 0; }
  private async getRecentEvents(since: Date): Promise<PerformanceEvent[]> { return []; }
  private async getSystemMetrics(since: Date): Promise<any> { return {}; }
  private async getAlgorithmStats(since: Date, algorithm?: string): Promise<any> { return {}; }
  private async getCostData(timeRange: DateRange): Promise<any> { return { totalCost: 0 }; }
  private async getUserEvents(userId: string, timeRange: DateRange): Promise<PerformanceEvent[]> { return []; }
  private async getUserSegmentAnalysis(timeRange: DateRange): Promise<any[]> { return []; }
  private async storeQualityMetrics(metrics: any): Promise<void> {}
  private async cleanupOldData(): Promise<void> {}

  private groupEventsByTime(events: PerformanceEvent[], granularity: string): Map<number, PerformanceEvent[]> {
    return new Map();
  }

  private calculateTrendDirection(dataPoints: TrendDataPoint[]): { direction: 'increasing' | 'decreasing' | 'stable'; changePercentage: number } {
    if (dataPoints.length < 2) return { direction: 'stable', changePercentage: 0 };
    
    const first = dataPoints[0].value;
    const last = dataPoints[dataPoints.length - 1].value;
    const changePercentage = first !== 0 ? ((last - first) / first) * 100 : 0;
    
    if (Math.abs(changePercentage) < 5) return { direction: 'stable', changePercentage };
    return { 
      direction: changePercentage > 0 ? 'increasing' : 'decreasing', 
      changePercentage: Math.abs(changePercentage) 
    };
  }

  private calculateEngagementScore(events: PerformanceEvent[]): number {
    const weights = { impression: 1, click: 3, conversion: 5, rating: 2 };
    const totalScore = events.reduce((sum, event) => sum + (weights[event.eventType] || 0), 0);
    return Math.min(100, totalScore / Math.max(1, events.length));
  }

  private getPreferredAlgorithms(events: PerformanceEvent[]): string[] {
    const algorithmCounts = new Map<string, number>();
    events.forEach(event => {
      const algorithm = event.metadata.algorithm || 'unknown';
      algorithmCounts.set(algorithm, (algorithmCounts.get(algorithm) || 0) + 1);
    });
    
    return Array.from(algorithmCounts.entries())
      .sort(([,a], [,b]) => b - a)
      .slice(0, 3)
      .map(([algorithm]) => algorithm);
  }

  private getActivityPattern(events: PerformanceEvent[]): Array<{ hour: number; activity: number }> {
    const hourCounts = new Array(24).fill(0);
    events.forEach(event => {
      hourCounts[event.timestamp.getHours()]++;
    });
    
    return hourCounts.map((activity, hour) => ({ hour, activity }));
  }

  private calculateDiversity(recommendations: Recommendation[]): number {
    const categories = new Set(recommendations.map(r => r.metadata.category));
    return categories.size / Math.max(1, recommendations.length);
  }

  private calculateNovelty(recommendations: Recommendation[], userProfile: UserProfile): number {
    // Calculate based on how different recommendations are from user's history
    return 0.5; // Placeholder
  }

  private calculateCoverage(recommendations: Recommendation[]): number {
    // Calculate what percentage of available items are being recommended
    return 0.3; // Placeholder
  }

  private generatePerformanceRecommendations(
    summary: AnalyticsMetrics,
    algorithmComparison: any[],
    trends: AnalyticsTrend[]
  ): string[] {
    const recommendations: string[] = [];
    
    if (summary.clickThroughRate < 0.05) {
      recommendations.push('Improve recommendation relevance - CTR is below 5%');
    }
    
    if (summary.conversionRate < 0.1) {
      recommendations.push('Focus on conversion optimization - rate is below 10%');
    }
    
    const bestAlgorithm = algorithmComparison[0];
    if (bestAlgorithm) {
      recommendations.push(`Consider increasing usage of ${bestAlgorithm.algorithm} algorithm - highest performing`);
    }
    
    return recommendations;
  }
}
