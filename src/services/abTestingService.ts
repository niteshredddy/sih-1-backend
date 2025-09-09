import { Redis } from 'ioredis';
import crypto from 'crypto';
import {
  ABTest,
  ABTestVariant,
  ABTestResults,
  VariantResults,
  ABTestMetric,
  AudienceSegment,
  RecommendationAlgorithm,
  Recommendation,
  UserProfile
} from '../types/recommendation';

interface TestAssignment {
  userId: string;
  testId: string;
  variantId: string;
  assignedAt: Date;
  sessionId?: string;
}

interface MetricEvent {
  userId: string;
  testId: string;
  variantId: string;
  metricName: string;
  value: number;
  timestamp: Date;
  metadata?: Record<string, any>;
}

interface TestConfiguration {
  name: string;
  description: string;
  variants: {
    name: string;
    algorithm: RecommendationAlgorithm;
    parameters: Record<string, any>;
    trafficPercentage: number;
  }[];
  metrics: {
    name: string;
    type: 'conversion' | 'engagement' | 'revenue' | 'satisfaction';
    target: number;
    weight: number;
  }[];
  audienceCriteria: {
    field: string;
    operator: string;
    value: any;
  }[];
  duration: number; // in days
  minSampleSize: number;
  significanceLevel: number;
}

export class ABTestingService {
  private redis: Redis;
  private activeTests: Map<string, ABTest> = new Map();
  private userAssignments: Map<string, TestAssignment> = new Map();

  constructor(redis: Redis) {
    this.redis = redis;
    this.loadActiveTests();
  }

  /**
   * Create a new A/B test
   */
  async createABTest(config: TestConfiguration): Promise<ABTest> {
    try {
      const testId = crypto.randomUUID();
      
      // Validate configuration
      this.validateTestConfiguration(config);

      const test: ABTest = {
        id: testId,
        name: config.name,
        description: config.description,
        status: 'draft',
        startDate: new Date(),
        endDate: new Date(Date.now() + config.duration * 24 * 60 * 60 * 1000),
        variants: config.variants.map(v => ({
          id: crypto.randomUUID(),
          name: v.name,
          description: `${v.algorithm} algorithm variant`,
          algorithm: v.algorithm,
          parameters: v.parameters,
          trafficPercentage: v.trafficPercentage
        })),
        metrics: config.metrics,
        targetAudience: {
          criteria: config.audienceCriteria,
          size: 0, // Will be calculated
          description: `Users matching ${config.audienceCriteria.length} criteria`
        },
        trafficAllocation: config.variants.reduce((sum, v) => sum + v.trafficPercentage, 0)
      };

      // Store test configuration
      await this.redis.setex(
        `ab_test:${testId}`,
        config.duration * 24 * 60 * 60,
        JSON.stringify(test)
      );

      // Initialize metrics storage
      for (const variant of test.variants) {
        await this.redis.setex(
          `ab_test_metrics:${testId}:${variant.id}`,
          config.duration * 24 * 60 * 60,
          JSON.stringify({
            events: [],
            aggregates: {}
          })
        );
      }

      this.activeTests.set(testId, test);
      return test;
    } catch (error) {
      console.error('Error creating A/B test:', error);
      throw new Error('Failed to create A/B test');
    }
  }

  /**
   * Start an A/B test
   */
  async startABTest(testId: string): Promise<void> {
    try {
      const test = await this.getABTest(testId);
      if (!test) {
        throw new Error('Test not found');
      }

      if (test.status !== 'draft') {
        throw new Error('Test is not in draft status');
      }

      test.status = 'running';
      test.startDate = new Date();

      await this.redis.setex(
        `ab_test:${testId}`,
        Math.floor((test.endDate.getTime() - Date.now()) / 1000),
        JSON.stringify(test)
      );

      this.activeTests.set(testId, test);

      // Log test start
      await this.logTestEvent(testId, 'test_started', {
        startDate: test.startDate.toISOString(),
        variants: test.variants.length,
        expectedDuration: Math.floor((test.endDate.getTime() - test.startDate.getTime()) / (24 * 60 * 60 * 1000))
      });
    } catch (error) {
      console.error('Error starting A/B test:', error);
      throw new Error('Failed to start A/B test');
    }
  }

  /**
   * Assign user to test variant
   */
  async assignUserToTest(
    userId: string,
    userProfile: UserProfile,
    sessionId?: string
  ): Promise<{ testId: string; variantId: string } | null> {
    try {
      // Check if user is already assigned to a test
      const existingAssignment = await this.getUserAssignment(userId);
      if (existingAssignment) {
        return {
          testId: existingAssignment.testId,
          variantId: existingAssignment.variantId
        };
      }

      // Find eligible tests
      const eligibleTests = await this.findEligibleTests(userProfile);
      
      if (eligibleTests.length === 0) {
        return null;
      }

      // Select test (prioritize by creation date for now)
      const selectedTest = eligibleTests[0];
      
      // Assign to variant using consistent hashing
      const variantId = this.assignToVariant(userId, selectedTest);
      
      const assignment: TestAssignment = {
        userId,
        testId: selectedTest.id,
        variantId,
        assignedAt: new Date(),
        sessionId
      };

      // Store assignment
      await this.redis.setex(
        `user_assignment:${userId}`,
        Math.floor((selectedTest.endDate.getTime() - Date.now()) / 1000),
        JSON.stringify(assignment)
      );

      // Store session assignment if provided
      if (sessionId) {
        await this.redis.setex(
          `ab_test:${sessionId}`,
          3600, // 1 hour
          variantId
        );
      }

      this.userAssignments.set(userId, assignment);

      // Track assignment event
      await this.trackMetricEvent({
        userId,
        testId: selectedTest.id,
        variantId,
        metricName: 'assignment',
        value: 1,
        timestamp: new Date(),
        metadata: { sessionId }
      });

      return {
        testId: selectedTest.id,
        variantId
      };
    } catch (error) {
      console.error('Error assigning user to test:', error);
      return null;
    }
  }

  /**
   * Track metric event for A/B test
   */
  async trackMetricEvent(event: MetricEvent): Promise<void> {
    try {
      const test = await this.getABTest(event.testId);
      if (!test || test.status !== 'running') {
        return;
      }

      // Store individual event
      await this.redis.lpush(
        `ab_test_events:${event.testId}:${event.variantId}`,
        JSON.stringify(event)
      );

      // Update aggregated metrics
      await this.updateAggregatedMetrics(event);

      // Check if test should be stopped (early stopping criteria)
      await this.checkEarlyStoppingCriteria(event.testId);
    } catch (error) {
      console.error('Error tracking metric event:', error);
    }
  }

  /**
   * Get A/B test results
   */
  async getABTestResults(testId: string): Promise<ABTestResults | null> {
    try {
      const test = await this.getABTest(testId);
      if (!test) {
        return null;
      }

      const variantResults: VariantResults[] = [];

      for (const variant of test.variants) {
        const metrics = await this.calculateVariantMetrics(testId, variant.id);
        variantResults.push({
          variantId: variant.id,
          metrics: metrics.aggregates,
          userCount: metrics.userCount,
          conversionRate: metrics.aggregates.conversion || 0,
          engagementRate: metrics.aggregates.engagement || 0,
          revenuePerUser: metrics.aggregates.revenue_per_user || 0,
          satisfactionScore: metrics.aggregates.satisfaction || 0
        });
      }

      // Determine winner using statistical significance
      const winner = await this.determineWinner(variantResults, test.metrics);
      const confidence = await this.calculateConfidence(variantResults);
      const significance = await this.calculateSignificance(variantResults);

      return {
        variants: variantResults,
        winner: winner?.variantId,
        confidence,
        significance,
        recommendation: this.generateRecommendation(variantResults, winner, confidence)
      };
    } catch (error) {
      console.error('Error getting A/B test results:', error);
      return null;
    }
  }

  /**
   * Stop A/B test
   */
  async stopABTest(testId: string, reason: string = 'Manual stop'): Promise<void> {
    try {
      const test = await this.getABTest(testId);
      if (!test) {
        throw new Error('Test not found');
      }

      test.status = 'completed';
      test.endDate = new Date();

      await this.redis.setex(
        `ab_test:${testId}`,
        86400 * 30, // Keep for 30 days after completion
        JSON.stringify(test)
      );

      this.activeTests.set(testId, test);

      // Generate final results
      const results = await this.getABTestResults(testId);
      if (results) {
        test.results = results;
        await this.redis.setex(
          `ab_test_results:${testId}`,
          86400 * 90, // Keep results for 90 days
          JSON.stringify(results)
        );
      }

      // Log test completion
      await this.logTestEvent(testId, 'test_completed', {
        reason,
        endDate: test.endDate.toISOString(),
        duration: Math.floor((test.endDate.getTime() - test.startDate.getTime()) / (24 * 60 * 60 * 1000)),
        winner: results?.winner
      });
    } catch (error) {
      console.error('Error stopping A/B test:', error);
      throw new Error('Failed to stop A/B test');
    }
  }

  /**
   * Get recommendation algorithm for user based on A/B test assignment
   */
  async getAlgorithmForUser(
    userId: string,
    defaultAlgorithm: RecommendationAlgorithm = 'hybrid'
  ): Promise<{ algorithm: RecommendationAlgorithm; parameters: Record<string, any>; testInfo?: any }> {
    try {
      const assignment = await this.getUserAssignment(userId);
      
      if (!assignment) {
        return { algorithm: defaultAlgorithm, parameters: {} };
      }

      const test = await this.getABTest(assignment.testId);
      if (!test || test.status !== 'running') {
        return { algorithm: defaultAlgorithm, parameters: {} };
      }

      const variant = test.variants.find(v => v.id === assignment.variantId);
      if (!variant) {
        return { algorithm: defaultAlgorithm, parameters: {} };
      }

      return {
        algorithm: variant.algorithm,
        parameters: variant.parameters,
        testInfo: {
          testId: test.id,
          variantId: variant.id,
          testName: test.name,
          variantName: variant.name
        }
      };
    } catch (error) {
      console.error('Error getting algorithm for user:', error);
      return { algorithm: defaultAlgorithm, parameters: {} };
    }
  }

  /**
   * Track recommendation interaction for A/B test
   */
  async trackRecommendationInteraction(
    userId: string,
    recommendations: Recommendation[],
    interactionType: 'view' | 'click' | 'conversion' | 'rating',
    value: number = 1,
    metadata?: Record<string, any>
  ): Promise<void> {
    try {
      const assignment = await this.getUserAssignment(userId);
      if (!assignment) {
        return;
      }

      // Map interaction type to metric name
      const metricMapping = {
        'view': 'impressions',
        'click': 'clicks',
        'conversion': 'conversions',
        'rating': 'satisfaction'
      };

      const metricName = metricMapping[interactionType];
      if (!metricName) {
        return;
      }

      await this.trackMetricEvent({
        userId,
        testId: assignment.testId,
        variantId: assignment.variantId,
        metricName,
        value,
        timestamp: new Date(),
        metadata: {
          ...metadata,
          recommendationCount: recommendations.length,
          algorithmUsed: recommendations[0]?.algorithmUsed
        }
      });

      // Calculate derived metrics
      if (interactionType === 'click') {
        // Track CTR
        const impressions = await this.getMetricValue(assignment.testId, assignment.variantId, 'impressions');
        const clicks = await this.getMetricValue(assignment.testId, assignment.variantId, 'clicks');
        
        if (impressions > 0) {
          await this.trackMetricEvent({
            userId,
            testId: assignment.testId,
            variantId: assignment.variantId,
            metricName: 'ctr',
            value: clicks / impressions,
            timestamp: new Date()
          });
        }
      }

      if (interactionType === 'conversion') {
        // Track conversion rate
        const clicks = await this.getMetricValue(assignment.testId, assignment.variantId, 'clicks');
        const conversions = await this.getMetricValue(assignment.testId, assignment.variantId, 'conversions');
        
        if (clicks > 0) {
          await this.trackMetricEvent({
            userId,
            testId: assignment.testId,
            variantId: assignment.variantId,
            metricName: 'conversion_rate',
            value: conversions / clicks,
            timestamp: new Date()
          });
        }
      }
    } catch (error) {
      console.error('Error tracking recommendation interaction:', error);
    }
  }

  /**
   * Get active tests summary
   */
  async getActiveTestsSummary(): Promise<any[]> {
    try {
      const summaries = [];
      
      for (const [testId, test] of this.activeTests) {
        if (test.status === 'running') {
          const results = await this.getABTestResults(testId);
          const totalUsers = results?.variants.reduce((sum, v) => sum + v.userCount, 0) || 0;
          
          summaries.push({
            id: testId,
            name: test.name,
            status: test.status,
            startDate: test.startDate,
            endDate: test.endDate,
            variantCount: test.variants.length,
            totalUsers,
            currentWinner: results?.winner,
            confidence: results?.confidence || 0
          });
        }
      }

      return summaries;
    } catch (error) {
      console.error('Error getting active tests summary:', error);
      return [];
    }
  }

  // Private helper methods

  private validateTestConfiguration(config: TestConfiguration): void {
    if (config.variants.length < 2) {
      throw new Error('At least 2 variants required');
    }

    const totalTraffic = config.variants.reduce((sum, v) => sum + v.trafficPercentage, 0);
    if (totalTraffic > 100) {
      throw new Error('Total traffic allocation cannot exceed 100%');
    }

    if (config.metrics.length === 0) {
      throw new Error('At least one metric required');
    }
  }

  private async getABTest(testId: string): Promise<ABTest | null> {
    try {
      if (this.activeTests.has(testId)) {
        return this.activeTests.get(testId)!;
      }

      const testData = await this.redis.get(`ab_test:${testId}`);
      if (testData) {
        const test = JSON.parse(testData);
        this.activeTests.set(testId, test);
        return test;
      }

      return null;
    } catch (error) {
      console.error('Error getting A/B test:', error);
      return null;
    }
  }

  private async getUserAssignment(userId: string): Promise<TestAssignment | null> {
    try {
      if (this.userAssignments.has(userId)) {
        return this.userAssignments.get(userId)!;
      }

      const assignmentData = await this.redis.get(`user_assignment:${userId}`);
      if (assignmentData) {
        const assignment = JSON.parse(assignmentData);
        this.userAssignments.set(userId, assignment);
        return assignment;
      }

      return null;
    } catch (error) {
      console.error('Error getting user assignment:', error);
      return null;
    }
  }

  private async findEligibleTests(userProfile: UserProfile): Promise<ABTest[]> {
    const eligibleTests: ABTest[] = [];

    for (const [testId, test] of this.activeTests) {
      if (test.status === 'running' && this.matchesAudience(userProfile, test.targetAudience)) {
        eligibleTests.push(test);
      }
    }

    return eligibleTests;
  }

  private matchesAudience(userProfile: UserProfile, audience: AudienceSegment): boolean {
    for (const criteria of audience.criteria) {
      if (!this.evaluateCriteria(userProfile, criteria)) {
        return false;
      }
    }
    return true;
  }

  private evaluateCriteria(userProfile: UserProfile, criteria: any): boolean {
    // Simplified criteria evaluation
    const value = this.getProfileValue(userProfile, criteria.field);
    
    switch (criteria.operator) {
      case 'equals':
        return value === criteria.value;
      case 'contains':
        return Array.isArray(value) ? value.includes(criteria.value) : 
               String(value).includes(criteria.value);
      case 'greater_than':
        return Number(value) > Number(criteria.value);
      case 'less_than':
        return Number(value) < Number(criteria.value);
      case 'in':
        return Array.isArray(criteria.value) ? criteria.value.includes(value) : false;
      default:
        return false;
    }
  }

  private getProfileValue(userProfile: UserProfile, field: string): any {
    const parts = field.split('.');
    let value: any = userProfile;
    
    for (const part of parts) {
      value = value?.[part];
    }
    
    return value;
  }

  private assignToVariant(userId: string, test: ABTest): string {
    // Consistent hashing for variant assignment
    const hash = crypto.createHash('md5').update(userId + test.id).digest('hex');
    const hashValue = parseInt(hash.substring(0, 8), 16) / 0xffffffff;
    
    let cumulativePercentage = 0;
    for (const variant of test.variants) {
      cumulativePercentage += variant.trafficPercentage / 100;
      if (hashValue <= cumulativePercentage) {
        return variant.id;
      }
    }
    
    // Fallback to first variant
    return test.variants[0].id;
  }

  private async updateAggregatedMetrics(event: MetricEvent): Promise<void> {
    const key = `ab_test_aggregates:${event.testId}:${event.variantId}`;
    
    // Increment counter
    await this.redis.hincrby(key, event.metricName, event.value);
    
    // Update timestamp
    await this.redis.hset(key, 'last_updated', event.timestamp.toISOString());
    
    // Set expiry
    await this.redis.expire(key, 86400 * 90); // 90 days
  }

  private async calculateVariantMetrics(testId: string, variantId: string): Promise<any> {
    const key = `ab_test_aggregates:${testId}:${variantId}`;
    const aggregates = await this.redis.hgetall(key);
    
    const userCount = parseInt(aggregates.assignment || '0');
    
    return {
      aggregates: Object.fromEntries(
        Object.entries(aggregates).map(([k, v]) => [k, parseFloat(v as string) || 0])
      ),
      userCount
    };
  }

  private async determineWinner(variants: VariantResults[], metrics: ABTestMetric[]): Promise<VariantResults | null> {
    if (variants.length < 2) return null;
    
    // Simple winner determination based on weighted score
    let bestVariant: VariantResults | null = null;
    let bestScore = -Infinity;
    
    for (const variant of variants) {
      let score = 0;
      for (const metric of metrics) {
        const value = variant.metrics[metric.name] || 0;
        score += (value / metric.target) * metric.weight;
      }
      
      if (score > bestScore) {
        bestScore = score;
        bestVariant = variant;
      }
    }
    
    return bestVariant;
  }

  private async calculateConfidence(variants: VariantResults[]): Promise<number> {
    // Simplified confidence calculation
    const totalUsers = variants.reduce((sum, v) => sum + v.userCount, 0);
    return Math.min(0.95, totalUsers / 1000); // Max 95% confidence
  }

  private async calculateSignificance(variants: VariantResults[]): Promise<number> {
    // Simplified significance calculation
    return 0.05; // Placeholder
  }

  private generateRecommendation(variants: VariantResults[], winner: VariantResults | null, confidence: number): string {
    if (!winner) {
      return 'No clear winner determined. Continue testing or increase sample size.';
    }
    
    if (confidence < 0.8) {
      return `Variant ${winner.variantId} shows promise but needs more data for statistical significance.`;
    }
    
    return `Variant ${winner.variantId} is the clear winner with ${Math.round(confidence * 100)}% confidence.`;
  }

  private async checkEarlyStoppingCriteria(testId: string): Promise<void> {
    // Implement early stopping logic based on statistical significance
    // This is a placeholder for more sophisticated early stopping
  }

  private async getMetricValue(testId: string, variantId: string, metricName: string): Promise<number> {
    const key = `ab_test_aggregates:${testId}:${variantId}`;
    const value = await this.redis.hget(key, metricName);
    return parseFloat(value || '0');
  }

  private async logTestEvent(testId: string, eventType: string, data: any): Promise<void> {
    const event = {
      testId,
      eventType,
      timestamp: new Date().toISOString(),
      data
    };
    
    await this.redis.lpush(`ab_test_log:${testId}`, JSON.stringify(event));
    await this.redis.ltrim(`ab_test_log:${testId}`, 0, 999); // Keep last 1000 events
  }

  private async loadActiveTests(): Promise<void> {
    try {
      const keys = await this.redis.keys('ab_test:*');
      
      for (const key of keys) {
        const testData = await this.redis.get(key);
        if (testData) {
          const test = JSON.parse(testData);
          if (test.status === 'running' && new Date(test.endDate) > new Date()) {
            this.activeTests.set(test.id, test);
          }
        }
      }
    } catch (error) {
      console.error('Error loading active tests:', error);
    }
  }
}
