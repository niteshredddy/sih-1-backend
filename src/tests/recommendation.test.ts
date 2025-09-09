import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import Redis from 'ioredis';
import { MLModelService } from '../services/mlModelService';
import { CollaborativeFilteringService } from '../services/collaborativeFilteringService';
import { ContentBasedFilteringService } from '../services/contentBasedFilteringService';
import { GeminiRecommendationService } from '../services/geminiRecommendationService';
import { ABTestingService } from '../services/abTestingService';
import { PerformanceAnalyticsService } from '../services/performanceAnalyticsService';
import { RecommendationCacheService } from '../services/recommendationCacheService';
import { BiasDetectionService } from '../services/biasDetectionService';
import { CostOptimizationService } from '../services/costOptimizationService';

// Mock Redis
const mockRedis = {
  get: jest.fn(),
  set: jest.fn(),
  setex: jest.fn(),
  del: jest.fn(),
  keys: jest.fn(),
  hgetall: jest.fn(),
  hincrby: jest.fn(),
  expire: jest.fn(),
  exists: jest.fn(),
  incrby: jest.fn(),
  pipeline: jest.fn(() => ({
    setex: jest.fn(),
    expire: jest.fn(),
    exec: jest.fn()
  })),
  memory: jest.fn()
} as any;

describe('Recommendation System Tests', () => {
  let mlModelService: MLModelService;
  let collaborativeService: CollaborativeFilteringService;
  let contentBasedService: ContentBasedFilteringService;
  let geminiService: GeminiRecommendationService;
  let abTestingService: ABTestingService;
  let analyticsService: PerformanceAnalyticsService;
  let cacheService: RecommendationCacheService;
  let biasService: BiasDetectionService;
  let costService: CostOptimizationService;

  beforeEach(() => {
    jest.clearAllMocks();
    mlModelService = new MLModelService(mockRedis);
    collaborativeService = new CollaborativeFilteringService(mockRedis);
    contentBasedService = new ContentBasedFilteringService(mockRedis);
    geminiService = new GeminiRecommendationService(mockRedis);
    abTestingService = new ABTestingService(mockRedis);
    analyticsService = new PerformanceAnalyticsService(mockRedis);
    cacheService = new RecommendationCacheService(mockRedis);
    biasService = new BiasDetectionService(mockRedis);
    costService = new CostOptimizationService(mockRedis);
  });

  describe('MLModelService', () => {
    it('should train collaborative filtering model', async () => {
      const mockInteractions = [
        { userId: 'user1', courseId: 'course1', rating: 5, timestamp: Date.now() },
        { userId: 'user2', courseId: 'course1', rating: 4, timestamp: Date.now() }
      ];

      mockRedis.setex.mockResolvedValue('OK');
      
      const result = await mlModelService.trainCollaborativeModel(mockInteractions);
      
      expect(result).toBeDefined();
      expect(result.modelId).toBeDefined();
      expect(result.accuracy).toBeGreaterThan(0);
      expect(mockRedis.setex).toHaveBeenCalled();
    });

    it('should generate ensemble recommendations', async () => {
      const mockRequest = {
        userId: 'user1',
        algorithm: 'ensemble' as const,
        count: 5,
        filters: {},
        context: {}
      };

      mockRedis.get.mockResolvedValue(JSON.stringify({
        modelId: 'test-model',
        userFactors: [[0.1, 0.2, 0.3]],
        itemFactors: [[0.2, 0.3, 0.4]]
      }));

      const result = await mlModelService.generateEnsembleRecommendations(mockRequest);
      
      expect(result).toBeDefined();
      expect(result.courses).toHaveLength(5);
      expect(result.confidence).toBeGreaterThan(0);
    });
  });

  describe('CollaborativeFilteringService', () => {
    it('should build user-item matrix', async () => {
      const mockInteractions = [
        { userId: 'user1', courseId: 'course1', rating: 5, timestamp: Date.now() },
        { userId: 'user1', courseId: 'course2', rating: 3, timestamp: Date.now() }
      ];

      const matrix = await collaborativeService.buildUserItemMatrix(mockInteractions);
      
      expect(matrix).toBeDefined();
      expect(matrix.users).toContain('user1');
      expect(matrix.items).toContain('course1');
    });

    it('should generate user-based recommendations', async () => {
      mockRedis.get.mockResolvedValue(JSON.stringify({
        users: ['user1', 'user2'],
        items: ['course1', 'course2'],
        matrix: [[5, 3], [4, 0]]
      }));

      const recommendations = await collaborativeService.getUserBasedRecommendations('user1', 3);
      
      expect(recommendations).toBeDefined();
      expect(recommendations.length).toBeLessThanOrEqual(3);
    });
  });

  describe('ContentBasedFilteringService', () => {
    it('should extract user features', async () => {
      const mockProfile = {
        id: 'user1',
        preferences: {
          subjects: ['computer-science', 'mathematics'],
          difficulty: 'intermediate',
          duration: 'medium'
        },
        academicRecord: {
          grades: [{ subject: 'math', grade: 'A' }],
          gpa: 3.8
        },
        demographics: {
          age: 22,
          location: 'Mumbai'
        }
      };

      const features = await contentBasedService.extractUserFeatures(mockProfile);
      
      expect(features).toBeDefined();
      expect(features.subjects).toContain('computer-science');
      expect(features.difficulty).toBe('intermediate');
    });

    it('should generate content-based recommendations', async () => {
      const mockRequest = {
        userId: 'user1',
        algorithm: 'content' as const,
        count: 5,
        filters: {},
        context: {}
      };

      const result = await contentBasedService.generateRecommendations(mockRequest);
      
      expect(result).toBeDefined();
      expect(result.courses).toHaveLength(5);
      expect(result.explanations).toBeDefined();
    });
  });

  describe('GeminiRecommendationService', () => {
    it('should handle rate limiting', async () => {
      mockRedis.get.mockResolvedValue('10'); // Current request count
      
      const canProceed = await geminiService['checkRateLimit']('user1');
      
      expect(canProceed).toBe(true);
      expect(mockRedis.get).toHaveBeenCalledWith('rate_limit:user1');
    });

    it('should generate conversational guidance', async () => {
      const mockRequest = {
        userId: 'user1',
        message: 'What career should I choose?',
        context: {
          userProfile: { preferences: { subjects: ['engineering'] } }
        }
      };

      // Mock successful API response
      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({
          response: 'Based on your interest in engineering...'
        })
      } as any);

      const result = await geminiService.generateConversationalGuidance(mockRequest);
      
      expect(result).toBeDefined();
      expect(result.response).toContain('engineering');
    });
  });

  describe('ABTestingService', () => {
    it('should create A/B test', async () => {
      const testConfig = {
        name: 'Algorithm Comparison',
        description: 'Test collaborative vs content-based filtering',
        variants: [
          { name: 'collaborative', weight: 0.5, config: { algorithm: 'collaborative' } },
          { name: 'content', weight: 0.5, config: { algorithm: 'content' } }
        ],
        metrics: ['ctr', 'conversion'],
        targetAudience: { minAge: 18, maxAge: 30 }
      };

      mockRedis.setex.mockResolvedValue('OK');
      
      const testId = await abTestingService.createTest(testConfig);
      
      expect(testId).toBeDefined();
      expect(mockRedis.setex).toHaveBeenCalled();
    });

    it('should assign user to variant', async () => {
      mockRedis.get.mockResolvedValue(JSON.stringify({
        id: 'test1',
        status: 'active',
        variants: [
          { name: 'A', weight: 0.5 },
          { name: 'B', weight: 0.5 }
        ]
      }));

      const variant = await abTestingService.assignUserToVariant('test1', 'user1');
      
      expect(variant).toBeDefined();
      expect(['A', 'B']).toContain(variant.name);
    });
  });

  describe('PerformanceAnalyticsService', () => {
    it('should track recommendation event', async () => {
      const event = {
        userId: 'user1',
        eventType: 'impression' as const,
        courseId: 'course1',
        algorithm: 'collaborative',
        timestamp: Date.now(),
        metadata: {}
      };

      mockRedis.hincrby.mockResolvedValue(1);
      
      await analyticsService.trackEvent(event);
      
      expect(mockRedis.hincrby).toHaveBeenCalled();
    });

    it('should calculate performance metrics', async () => {
      mockRedis.hgetall.mockResolvedValue({
        impressions: '100',
        clicks: '20',
        conversions: '5'
      });

      const metrics = await analyticsService.calculateMetrics('user1', 'daily');
      
      expect(metrics).toBeDefined();
      expect(metrics.ctr).toBe(0.2);
      expect(metrics.conversionRate).toBe(0.25);
    });
  });

  describe('RecommendationCacheService', () => {
    it('should cache recommendations', async () => {
      const request = {
        userId: 'user1',
        algorithm: 'collaborative' as const,
        count: 5,
        filters: {},
        context: {}
      };

      const response = {
        userId: 'user1',
        courses: [],
        confidence: 0.8,
        algorithm: 'collaborative' as const,
        timestamp: Date.now(),
        explanations: {}
      };

      mockRedis.setex.mockResolvedValue('OK');
      
      await cacheService.cacheRecommendations('user1', request, response);
      
      expect(mockRedis.setex).toHaveBeenCalled();
    });

    it('should retrieve cached recommendations', async () => {
      const request = {
        userId: 'user1',
        algorithm: 'collaborative' as const,
        count: 5,
        filters: {},
        context: {}
      };

      mockRedis.get.mockResolvedValue(JSON.stringify({
        data: { courses: [], confidence: 0.8 },
        timestamp: Date.now(),
        ttl: 3600
      }));

      const cached = await cacheService.getCachedRecommendations('user1', request);
      
      expect(cached).toBeDefined();
      expect(cached?.confidence).toBe(0.8);
    });
  });

  describe('BiasDetectionService', () => {
    it('should analyze bias in recommendations', async () => {
      const mockRecommendations = [{
        userId: 'user1',
        courses: [],
        confidence: 0.8,
        algorithm: 'collaborative' as const,
        timestamp: Date.now(),
        explanations: {}
      }];

      const mockProfiles = [{
        id: 'user1',
        demographics: { gender: 'male', age: 25 }
      }];

      mockRedis.setex.mockResolvedValue('OK');
      
      const biasMetrics = await biasService.analyzeBias(mockRecommendations, mockProfiles as any);
      
      expect(biasMetrics).toBeDefined();
      expect(biasMetrics.overallBiasScore).toBeGreaterThanOrEqual(0);
      expect(biasMetrics.timestamp).toBeDefined();
    });

    it('should generate fairness report', async () => {
      const timeRange = {
        start: new Date('2024-01-01'),
        end: new Date('2024-01-31')
      };

      const report = await biasService.generateFairnessReport(timeRange);
      
      expect(report).toBeDefined();
      expect(report.timeRange).toEqual(timeRange);
      expect(report.overallFairnessScore).toBeGreaterThanOrEqual(0);
    });
  });

  describe('CostOptimizationService', () => {
    it('should track API usage', async () => {
      mockRedis.hincrby.mockResolvedValue(1);
      mockRedis.expire.mockResolvedValue(1);
      
      await costService.trackApiUsage('gemini', 'recommendation', 0.002, 'user1');
      
      expect(mockRedis.hincrby).toHaveBeenCalledTimes(4); // usage, cost, type, user usage
      expect(mockRedis.expire).toHaveBeenCalled();
    });

    it('should get usage metrics', async () => {
      mockRedis.hgetall.mockResolvedValue({
        gemini: '100',
        embedding: '50'
      });

      const metrics = await costService.getUsageMetrics('daily');
      
      expect(metrics).toBeDefined();
      expect(metrics.totalRequests).toBeGreaterThan(0);
      expect(metrics.serviceBreakdown).toBeDefined();
    });

    it('should check budget allowance', async () => {
      mockRedis.hgetall.mockResolvedValue({ gemini: '1000' }); // $0.10 spent
      
      const allowed = await costService.shouldAllowRequest('gemini', 0.001, 'user1');
      
      expect(allowed).toBe(true);
    });
  });

  describe('Integration Tests', () => {
    it('should handle complete recommendation flow', async () => {
      const request = {
        userId: 'user1',
        algorithm: 'ensemble' as const,
        count: 5,
        filters: { subjects: ['computer-science'] },
        context: { source: 'web' }
      };

      // Mock cache miss
      mockRedis.get.mockResolvedValueOnce(null);
      
      // Mock ML model data
      mockRedis.get.mockResolvedValue(JSON.stringify({
        modelId: 'test-model',
        userFactors: [[0.1, 0.2, 0.3]],
        itemFactors: [[0.2, 0.3, 0.4]]
      }));

      // Mock successful caching
      mockRedis.setex.mockResolvedValue('OK');

      const recommendations = await mlModelService.generateEnsembleRecommendations(request);
      
      expect(recommendations).toBeDefined();
      expect(recommendations.courses).toHaveLength(5);
      expect(recommendations.algorithm).toBe('ensemble');
    });

    it('should handle error scenarios gracefully', async () => {
      const request = {
        userId: 'invalid-user',
        algorithm: 'collaborative' as const,
        count: 5,
        filters: {},
        context: {}
      };

      // Mock Redis error
      mockRedis.get.mockRejectedValue(new Error('Redis connection failed'));

      const recommendations = await collaborativeService.getUserBasedRecommendations('invalid-user', 5);
      
      // Should return empty array or fallback recommendations
      expect(recommendations).toBeDefined();
      expect(Array.isArray(recommendations)).toBe(true);
    });
  });

  describe('Performance Tests', () => {
    it('should handle high-volume recommendation requests', async () => {
      const requests = Array.from({ length: 100 }, (_, i) => ({
        userId: `user${i}`,
        algorithm: 'collaborative' as const,
        count: 5,
        filters: {},
        context: {}
      }));

      mockRedis.get.mockResolvedValue(JSON.stringify({
        users: ['user1', 'user2'],
        items: ['course1', 'course2'],
        matrix: [[5, 3], [4, 0]]
      }));

      const startTime = Date.now();
      const promises = requests.map(req => 
        collaborativeService.getUserBasedRecommendations(req.userId, req.count)
      );
      
      await Promise.all(promises);
      const endTime = Date.now();
      
      const avgResponseTime = (endTime - startTime) / requests.length;
      expect(avgResponseTime).toBeLessThan(100); // Should be under 100ms per request
    });
  });
});
