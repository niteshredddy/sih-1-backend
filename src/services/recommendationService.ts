import Redis from 'ioredis';
import { MLModelService } from './mlModelService';
import { CollaborativeFilteringService } from './collaborativeFilteringService';
import { ContentBasedFilteringService } from './contentBasedFilteringService';
import { GeminiRecommendationService } from './geminiRecommendationService';
import { ABTestingService } from './abTestingService';
import { PerformanceAnalyticsService } from './performanceAnalyticsService';
import { RecommendationCacheService } from './recommendationCacheService';
import { BiasDetectionService } from './biasDetectionService';
import { CostOptimizationService } from './costOptimizationService';
import { 
  RecommendationRequest, 
  RecommendationResponse,
  UserProfile,
  CourseMetadata
} from '../types/recommendation';

export class RecommendationService {
  private mlModelService: MLModelService;
  private collaborativeService: CollaborativeFilteringService;
  private contentBasedService: ContentBasedFilteringService;
  private geminiService: GeminiRecommendationService;
  private abTestingService: ABTestingService;
  private analyticsService: PerformanceAnalyticsService;
  private cacheService: RecommendationCacheService;
  private biasService: BiasDetectionService;
  private costService: CostOptimizationService;

  constructor(redis: Redis) {
    this.mlModelService = new MLModelService(redis);
    this.collaborativeService = new CollaborativeFilteringService(redis);
    this.contentBasedService = new ContentBasedFilteringService(redis);
    this.geminiService = new GeminiRecommendationService(redis);
    this.abTestingService = new ABTestingService(redis);
    this.analyticsService = new PerformanceAnalyticsService(redis);
    this.cacheService = new RecommendationCacheService(redis);
    this.biasService = new BiasDetectionService(redis);
    this.costService = new CostOptimizationService(redis);
  }

  // Main recommendation generation method
  async generateRecommendations(request: RecommendationRequest): Promise<RecommendationResponse> {
    try {
      // Check cache first
      const cached = await this.cacheService.getCachedRecommendations(request.userId, request);
      if (cached) {
        await this.analyticsService.trackEvent({
          userId: request.userId,
          eventType: 'cache_hit',
          algorithm: request.algorithm,
          timestamp: Date.now(),
          metadata: { source: 'cache' }
        });
        return cached;
      }

      // Check A/B test assignment
      const testVariant = await this.getTestVariant(request.userId);
      if (testVariant) {
        request.algorithm = testVariant.config.algorithm || request.algorithm;
      }

      // Check cost optimization
      const estimatedCost = this.estimateRequestCost(request);
      const allowRequest = await this.costService.shouldAllowRequest(
        request.algorithm, 
        estimatedCost, 
        request.userId
      );

      if (!allowRequest) {
        return this.getFallbackRecommendations(request);
      }

      // Generate recommendations based on algorithm
      let recommendations: RecommendationResponse;
      
      switch (request.algorithm) {
        case 'collaborative':
          recommendations = await this.generateCollaborativeRecommendations(request);
          break;
        case 'content':
          recommendations = await this.generateContentBasedRecommendations(request);
          break;
        case 'gemini':
          recommendations = await this.generateGeminiRecommendations(request);
          break;
        case 'ensemble':
        default:
          recommendations = await this.generateEnsembleRecommendations(request);
          break;
      }

      // Apply bias mitigation if needed
      recommendations = await this.applyBiasMitigation(recommendations, request);

      // Cache the results
      await this.cacheService.cacheRecommendations(request.userId, request, recommendations);

      // Track analytics
      await this.analyticsService.trackEvent({
        userId: request.userId,
        eventType: 'recommendation_generated',
        algorithm: request.algorithm,
        timestamp: Date.now(),
        metadata: { 
          count: recommendations.courses.length,
          confidence: recommendations.confidence
        }
      });

      // Track cost
      await this.costService.trackApiUsage(
        request.algorithm,
        'recommendation',
        estimatedCost,
        request.userId
      );

      return recommendations;

    } catch (error) {
      console.error('Error generating recommendations:', error);
      
      // Track error
      await this.analyticsService.trackEvent({
        userId: request.userId,
        eventType: 'recommendation_error',
        algorithm: request.algorithm,
        timestamp: Date.now(),
        metadata: { error: error.message }
      });

      return this.getFallbackRecommendations(request);
    }
  }

  // Generate conversational career guidance
  async generateCareerGuidance(
    userId: string,
    message: string,
    context: any
  ): Promise<any> {
    try {
      const request = {
        userId,
        message,
        context
      };

      return await this.geminiService.generateConversationalGuidance(request);
    } catch (error) {
      console.error('Error generating career guidance:', error);
      return {
        response: 'I apologize, but I\'m having trouble processing your request right now. Please try again later.',
        confidence: 0.1,
        suggestions: []
      };
    }
  }

  // Track user interaction with recommendations
  async trackInteraction(
    userId: string,
    courseId: string,
    interactionType: 'view' | 'click' | 'apply' | 'save' | 'share',
    metadata: any = {}
  ): Promise<void> {
    try {
      await this.analyticsService.trackEvent({
        userId,
        eventType: interactionType,
        courseId,
        timestamp: Date.now(),
        metadata
      });

      // Update collaborative filtering data
      const rating = this.mapInteractionToRating(interactionType);
      if (rating > 0) {
        await this.collaborativeService.updateUserInteraction(userId, courseId, rating);
      }
    } catch (error) {
      console.error('Error tracking interaction:', error);
    }
  }

  // Get recommendation analytics
  async getAnalytics(
    userId?: string,
    timeframe: 'daily' | 'weekly' | 'monthly' = 'daily'
  ): Promise<any> {
    try {
      return await this.analyticsService.getAnalytics(userId, timeframe);
    } catch (error) {
      console.error('Error getting analytics:', error);
      return null;
    }
  }

  // Get bias detection report
  async getBiasReport(timeRange: { start: Date; end: Date }): Promise<any> {
    try {
      return await this.biasService.generateFairnessReport(timeRange);
    } catch (error) {
      console.error('Error generating bias report:', error);
      return null;
    }
  }

  // Get cost optimization report
  async getCostReport(startDate: Date, endDate: Date): Promise<any> {
    try {
      return await this.costService.generateCostReport(startDate, endDate);
    } catch (error) {
      console.error('Error generating cost report:', error);
      return null;
    }
  }

  // Private helper methods
  private async generateCollaborativeRecommendations(
    request: RecommendationRequest
  ): Promise<RecommendationResponse> {
    const recommendations = await this.collaborativeService.getHybridRecommendations(
      request.userId,
      request.count
    );

    return {
      userId: request.userId,
      courses: recommendations.map(rec => ({
        id: rec.courseId,
        title: rec.title || 'Course Title',
        description: rec.description || 'Course Description',
        provider: rec.provider || 'Provider',
        rating: rec.rating || 0,
        duration: rec.duration || 'Duration',
        level: rec.level || 'Beginner',
        price: rec.price || 0,
        tags: rec.tags || [],
        url: rec.url || ''
      })),
      confidence: recommendations.length > 0 ? 0.8 : 0.1,
      algorithm: 'collaborative',
      timestamp: Date.now(),
      explanations: {
        primary: 'Based on users with similar preferences',
        factors: ['User similarity', 'Item popularity', 'Historical interactions']
      }
    };
  }

  private async generateContentBasedRecommendations(
    request: RecommendationRequest
  ): Promise<RecommendationResponse> {
    return await this.contentBasedService.generateRecommendations(request);
  }

  private async generateGeminiRecommendations(
    request: RecommendationRequest
  ): Promise<RecommendationResponse> {
    return await this.geminiService.generateRecommendations(request);
  }

  private async generateEnsembleRecommendations(
    request: RecommendationRequest
  ): Promise<RecommendationResponse> {
    return await this.mlModelService.generateEnsembleRecommendations(request);
  }

  private async getTestVariant(userId: string): Promise<any> {
    try {
      // Get active A/B tests
      const activeTests = await this.abTestingService.getActiveTests();
      
      for (const test of activeTests) {
        const variant = await this.abTestingService.assignUserToVariant(test.id, userId);
        if (variant) {
          return variant;
        }
      }
      
      return null;
    } catch (error) {
      console.error('Error getting test variant:', error);
      return null;
    }
  }

  private estimateRequestCost(request: RecommendationRequest): number {
    const baseCosts = {
      collaborative: 0.001,
      content: 0.0005,
      gemini: 0.002,
      ensemble: 0.003
    };

    return baseCosts[request.algorithm] || 0.001;
  }

  private async applyBiasMitigation(
    recommendations: RecommendationResponse,
    request: RecommendationRequest
  ): Promise<RecommendationResponse> {
    try {
      // Get user profile for bias analysis
      const userProfile = await this.getUserProfile(request.userId);
      if (!userProfile) return recommendations;

      // Apply bias mitigation
      const mitigatedRecommendations = await this.biasService.mitigateBias(
        [recommendations],
        [userProfile],
        'reranking'
      );

      return mitigatedRecommendations[0] || recommendations;
    } catch (error) {
      console.error('Error applying bias mitigation:', error);
      return recommendations;
    }
  }

  private async getFallbackRecommendations(
    request: RecommendationRequest
  ): Promise<RecommendationResponse> {
    // Return popular courses as fallback
    return {
      userId: request.userId,
      courses: [
        {
          id: 'fallback-1',
          title: 'Introduction to Computer Science',
          description: 'Learn the basics of programming and computer science',
          provider: 'Tech University',
          rating: 4.5,
          duration: '12 weeks',
          level: 'Beginner',
          price: 0,
          tags: ['programming', 'computer-science'],
          url: '/courses/intro-cs'
        }
      ],
      confidence: 0.3,
      algorithm: 'fallback',
      timestamp: Date.now(),
      explanations: {
        primary: 'Popular courses (fallback)',
        factors: ['High ratings', 'Popular among users']
      }
    };
  }

  private mapInteractionToRating(interactionType: string): number {
    const ratingMap = {
      view: 1,
      click: 2,
      save: 3,
      share: 4,
      apply: 5
    };

    return ratingMap[interactionType] || 0;
  }

  private async getUserProfile(userId: string): Promise<UserProfile | null> {
    try {
      // This would typically fetch from your user database
      // For now, return a mock profile
      return {
        id: userId,
        preferences: {
          subjects: ['computer-science'],
          difficulty: 'intermediate',
          duration: 'medium',
          format: 'online',
          budget: 1000
        },
        demographics: {
          age: 25,
          gender: 'unknown',
          location: 'India',
          education: 'bachelor',
          experience: 'entry'
        }
      } as UserProfile;
    } catch (error) {
      console.error('Error getting user profile:', error);
      return null;
    }
  }
}
