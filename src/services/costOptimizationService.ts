import Redis from 'ioredis';
import { 
  CostOptimizationConfig, 
  ApiUsageMetrics, 
  CostReport,
  OptimizationStrategy,
  BudgetAlert
} from '../types/recommendation';

export class CostOptimizationService {
  private redis: Redis;
  private config: CostOptimizationConfig;

  constructor(redis: Redis) {
    this.redis = redis;
    this.config = {
      budgetLimits: {
        daily: 100,
        monthly: 2500,
        yearly: 25000
      },
      costPerRequest: {
        gemini: 0.002,
        embedding: 0.0001,
        inference: 0.001
      },
      optimizationStrategies: ['caching', 'batching', 'throttling', 'fallback'],
      alertThresholds: {
        daily: 0.8,
        monthly: 0.9,
        yearly: 0.95
      },
      cachingEnabled: true,
      batchingEnabled: true,
      throttlingEnabled: true
    };
  }

  // Track API usage and costs
  async trackApiUsage(
    service: string,
    requestType: string,
    cost: number,
    userId?: string
  ): Promise<void> {
    try {
      const timestamp = Date.now();
      const date = new Date().toISOString().split('T')[0];
      
      // Track overall usage
      await this.redis.hincrby(`api_usage:${date}`, service, 1);
      await this.redis.hincrby(`api_cost:${date}`, service, Math.round(cost * 10000)); // Store in 0.0001 units
      
      // Track by request type
      await this.redis.hincrby(`api_usage_type:${date}`, `${service}:${requestType}`, 1);
      
      // Track user-specific usage if provided
      if (userId) {
        await this.redis.hincrby(`user_api_usage:${userId}:${date}`, service, 1);
        await this.redis.hincrby(`user_api_cost:${userId}:${date}`, service, Math.round(cost * 10000));
      }

      // Set expiration for daily keys (30 days)
      await this.redis.expire(`api_usage:${date}`, 86400 * 30);
      await this.redis.expire(`api_cost:${date}`, 86400 * 30);
      
      // Check budget alerts
      await this.checkBudgetAlerts(date);
      
    } catch (error) {
      console.error('Error tracking API usage:', error);
    }
  }

  // Get current usage metrics
  async getUsageMetrics(timeframe: 'daily' | 'monthly' | 'yearly' = 'daily'): Promise<ApiUsageMetrics> {
    try {
      const dates = this.getDateRange(timeframe);
      let totalRequests = 0;
      let totalCost = 0;
      const serviceBreakdown: Record<string, { requests: number; cost: number }> = {};

      for (const date of dates) {
        const usage = await this.redis.hgetall(`api_usage:${date}`);
        const costs = await this.redis.hgetall(`api_cost:${date}`);

        for (const [service, requests] of Object.entries(usage)) {
          const requestCount = parseInt(requests) || 0;
          const serviceCost = (parseInt(costs[service]) || 0) / 10000;

          totalRequests += requestCount;
          totalCost += serviceCost;

          if (!serviceBreakdown[service]) {
            serviceBreakdown[service] = { requests: 0, cost: 0 };
          }
          serviceBreakdown[service].requests += requestCount;
          serviceBreakdown[service].cost += serviceCost;
        }
      }

      return {
        timeframe,
        totalRequests,
        totalCost,
        serviceBreakdown,
        budgetUtilization: totalCost / this.config.budgetLimits[timeframe],
        timestamp: Date.now()
      };
    } catch (error) {
      console.error('Error getting usage metrics:', error);
      return {
        timeframe,
        totalRequests: 0,
        totalCost: 0,
        serviceBreakdown: {},
        budgetUtilization: 0,
        timestamp: Date.now()
      };
    }
  }

  // Optimize API usage based on current patterns
  async optimizeUsage(): Promise<OptimizationStrategy[]> {
    try {
      const metrics = await this.getUsageMetrics('daily');
      const strategies: OptimizationStrategy[] = [];

      // Analyze usage patterns and suggest optimizations
      if (metrics.budgetUtilization > 0.8) {
        strategies.push({
          type: 'throttling',
          description: 'Implement request throttling to control costs',
          expectedSavings: 0.2,
          implementation: 'Reduce API call frequency during peak usage'
        });
      }

      // Check for high-cost services
      for (const [service, data] of Object.entries(metrics.serviceBreakdown)) {
        if (data.cost > metrics.totalCost * 0.5) {
          strategies.push({
            type: 'caching',
            description: `Increase caching for ${service} service`,
            expectedSavings: 0.3,
            implementation: `Cache ${service} responses for longer periods`
          });
        }
      }

      // Suggest batching for high-volume services
      const highVolumeServices = Object.entries(metrics.serviceBreakdown)
        .filter(([_, data]) => data.requests > 1000)
        .map(([service]) => service);

      if (highVolumeServices.length > 0) {
        strategies.push({
          type: 'batching',
          description: 'Implement request batching for high-volume services',
          expectedSavings: 0.15,
          implementation: 'Batch multiple requests into single API calls'
        });
      }

      return strategies;
    } catch (error) {
      console.error('Error optimizing usage:', error);
      return [];
    }
  }

  // Generate cost report
  async generateCostReport(
    startDate: Date,
    endDate: Date
  ): Promise<CostReport> {
    try {
      const dates = this.getDateRangeFromPeriod(startDate, endDate);
      const dailyCosts: Record<string, number> = {};
      const serviceCosts: Record<string, number> = {};
      let totalCost = 0;

      for (const date of dates) {
        const costs = await this.redis.hgetall(`api_cost:${date}`);
        let dayCost = 0;

        for (const [service, cost] of Object.entries(costs)) {
          const serviceCost = (parseInt(cost) || 0) / 10000;
          dayCost += serviceCost;
          serviceCosts[service] = (serviceCosts[service] || 0) + serviceCost;
        }

        dailyCosts[date] = dayCost;
        totalCost += dayCost;
      }

      const optimizationStrategies = await this.optimizeUsage();
      const projectedSavings = optimizationStrategies.reduce(
        (sum, strategy) => sum + (strategy.expectedSavings * totalCost), 0
      );

      return {
        period: { start: startDate, end: endDate },
        totalCost,
        dailyCosts,
        serviceCosts,
        optimizationStrategies,
        projectedSavings,
        budgetStatus: {
          allocated: this.config.budgetLimits.monthly,
          used: totalCost,
          remaining: this.config.budgetLimits.monthly - totalCost
        },
        recommendations: this.generateCostRecommendations(totalCost, serviceCosts)
      };
    } catch (error) {
      console.error('Error generating cost report:', error);
      throw error;
    }
  }

  // Implement cost-saving strategies
  async implementOptimization(strategy: OptimizationStrategy): Promise<boolean> {
    try {
      switch (strategy.type) {
        case 'caching':
          return this.enableAggressiveCaching();
        case 'batching':
          return this.enableRequestBatching();
        case 'throttling':
          return this.enableRequestThrottling();
        case 'fallback':
          return this.enableFallbackMechanisms();
        default:
          return false;
      }
    } catch (error) {
      console.error('Error implementing optimization:', error);
      return false;
    }
  }

  // Check if request should be allowed based on budget
  async shouldAllowRequest(
    service: string,
    estimatedCost: number,
    userId?: string
  ): Promise<boolean> {
    try {
      const today = new Date().toISOString().split('T')[0];
      const currentCost = await this.getDailyCost(today);
      
      // Check daily budget
      if (currentCost + estimatedCost > this.config.budgetLimits.daily) {
        return false;
      }

      // Check user-specific limits if applicable
      if (userId) {
        const userCost = await this.getUserDailyCost(userId, today);
        const userLimit = this.config.budgetLimits.daily * 0.1; // 10% per user max
        if (userCost + estimatedCost > userLimit) {
          return false;
        }
      }

      return true;
    } catch (error) {
      console.error('Error checking request allowance:', error);
      return true; // Allow by default on error
    }
  }

  // Set budget alerts
  async setBudgetAlert(
    type: 'daily' | 'monthly' | 'yearly',
    threshold: number,
    callback: (alert: BudgetAlert) => void
  ): Promise<void> {
    try {
      const alertKey = `budget_alert:${type}:${threshold}`;
      await this.redis.set(alertKey, JSON.stringify({
        type,
        threshold,
        enabled: true,
        createdAt: Date.now()
      }));
    } catch (error) {
      console.error('Error setting budget alert:', error);
    }
  }

  // Private helper methods
  private getDateRange(timeframe: 'daily' | 'monthly' | 'yearly'): string[] {
    const dates: string[] = [];
    const now = new Date();

    switch (timeframe) {
      case 'daily':
        dates.push(now.toISOString().split('T')[0]);
        break;
      case 'monthly':
        for (let i = 0; i < 30; i++) {
          const date = new Date(now);
          date.setDate(date.getDate() - i);
          dates.push(date.toISOString().split('T')[0]);
        }
        break;
      case 'yearly':
        for (let i = 0; i < 365; i++) {
          const date = new Date(now);
          date.setDate(date.getDate() - i);
          dates.push(date.toISOString().split('T')[0]);
        }
        break;
    }

    return dates;
  }

  private getDateRangeFromPeriod(start: Date, end: Date): string[] {
    const dates: string[] = [];
    const current = new Date(start);

    while (current <= end) {
      dates.push(current.toISOString().split('T')[0]);
      current.setDate(current.getDate() + 1);
    }

    return dates;
  }

  private async getDailyCost(date: string): Promise<number> {
    const costs = await this.redis.hgetall(`api_cost:${date}`);
    return Object.values(costs).reduce((sum, cost) => sum + (parseInt(cost) || 0), 0) / 10000;
  }

  private async getUserDailyCost(userId: string, date: string): Promise<number> {
    const costs = await this.redis.hgetall(`user_api_cost:${userId}:${date}`);
    return Object.values(costs).reduce((sum, cost) => sum + (parseInt(cost) || 0), 0) / 10000;
  }

  private async checkBudgetAlerts(date: string): Promise<void> {
    try {
      const dailyCost = await this.getDailyCost(date);
      const dailyUtilization = dailyCost / this.config.budgetLimits.daily;

      if (dailyUtilization >= this.config.alertThresholds.daily) {
        console.warn(`Daily budget alert: ${(dailyUtilization * 100).toFixed(1)}% utilized`);
        // In production, send actual alerts (email, Slack, etc.)
      }
    } catch (error) {
      console.error('Error checking budget alerts:', error);
    }
  }

  private generateCostRecommendations(
    totalCost: number,
    serviceCosts: Record<string, number>
  ): string[] {
    const recommendations: string[] = [];

    if (totalCost > this.config.budgetLimits.monthly * 0.8) {
      recommendations.push('Consider implementing request throttling to control costs');
    }

    const highestCostService = Object.entries(serviceCosts)
      .sort(([,a], [,b]) => b - a)[0];

    if (highestCostService && highestCostService[1] > totalCost * 0.5) {
      recommendations.push(`Focus optimization efforts on ${highestCostService[0]} service`);
    }

    if (serviceCosts.gemini > totalCost * 0.7) {
      recommendations.push('Implement more aggressive caching for Gemini API calls');
    }

    return recommendations;
  }

  private async enableAggressiveCaching(): Promise<boolean> {
    // Update cache configuration for longer TTL
    await this.redis.set('cache_config:aggressive', 'true');
    return true;
  }

  private async enableRequestBatching(): Promise<boolean> {
    // Enable batching configuration
    await this.redis.set('batching_config:enabled', 'true');
    return true;
  }

  private async enableRequestThrottling(): Promise<boolean> {
    // Enable throttling configuration
    await this.redis.set('throttling_config:enabled', 'true');
    return true;
  }

  private async enableFallbackMechanisms(): Promise<boolean> {
    // Enable fallback configuration
    await this.redis.set('fallback_config:enabled', 'true');
    return true;
  }
}
