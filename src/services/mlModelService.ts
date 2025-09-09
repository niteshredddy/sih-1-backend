import { Redis } from 'ioredis';
import axios from 'axios';
import {
  UserProfile,
  CourseMetadata,
  Recommendation,
  MLModel,
  ModelMetrics,
  QuizResult,
  UserInteraction,
  RecommendationRequest,
  GeminiRecommendationRequest,
  GeminiRecommendationResponse
} from '../types/recommendation';

interface TrainingData {
  userFeatures: number[][];
  itemFeatures: number[][];
  interactions: InteractionMatrix;
  userIds: string[];
  itemIds: string[];
}

interface InteractionMatrix {
  [userId: string]: {
    [itemId: string]: number; // rating or interaction strength
  };
}

interface ModelPrediction {
  itemId: string;
  score: number;
  confidence: number;
  features: Record<string, number>;
}

export class MLModelService {
  private redis: Redis;
  private models: Map<string, MLModel> = new Map();
  private geminiApiKey: string;
  private geminiApiUrl: string;

  constructor(redis: Redis) {
    this.redis = redis;
    this.geminiApiKey = process.env.GEMINI_API_KEY || '';
    this.geminiApiUrl = process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com/v1beta';
  }

  /**
   * Train collaborative filtering model
   */
  async trainCollaborativeFilteringModel(
    trainingData: TrainingData,
    hyperparameters: Record<string, any> = {}
  ): Promise<MLModel> {
    try {
      const modelId = `cf_model_${Date.now()}`;
      
      // Default hyperparameters
      const params = {
        factors: hyperparameters.factors || 50,
        regularization: hyperparameters.regularization || 0.01,
        learningRate: hyperparameters.learningRate || 0.01,
        iterations: hyperparameters.iterations || 100,
        ...hyperparameters
      };

      // Implement matrix factorization using SVD
      const { userMatrix, itemMatrix } = await this.performMatrixFactorization(
        trainingData.interactions,
        params
      );

      // Calculate model metrics
      const metrics = await this.evaluateModel(
        userMatrix,
        itemMatrix,
        trainingData.interactions
      );

      const model: MLModel = {
        id: modelId,
        name: 'Collaborative Filtering Model',
        type: 'collaborative_filtering',
        version: '1.0.0',
        accuracy: metrics,
        trainingData: {
          userCount: trainingData.userIds.length,
          itemCount: trainingData.itemIds.length,
          interactionCount: Object.values(trainingData.interactions)
            .reduce((sum, userInteractions) => sum + Object.keys(userInteractions).length, 0),
          sparsity: this.calculateSparsity(trainingData.interactions),
          lastUpdated: new Date(),
          dataQuality: 0.85 // Placeholder
        },
        features: [
          { name: 'user_factors', type: 'embedding', importance: 0.8, description: 'User latent factors' },
          { name: 'item_factors', type: 'embedding', importance: 0.8, description: 'Item latent factors' },
          { name: 'bias_user', type: 'numerical', importance: 0.3, description: 'User bias term' },
          { name: 'bias_item', type: 'numerical', importance: 0.3, description: 'Item bias term' }
        ],
        hyperparameters: params,
        lastTrained: new Date(),
        status: 'ready'
      };

      // Store model matrices in Redis
      await this.redis.setex(
        `model:${modelId}:user_matrix`,
        86400 * 7, // 7 days
        JSON.stringify(userMatrix)
      );
      
      await this.redis.setex(
        `model:${modelId}:item_matrix`,
        86400 * 7,
        JSON.stringify(itemMatrix)
      );

      // Store model metadata
      await this.redis.setex(
        `model:${modelId}:metadata`,
        86400 * 7,
        JSON.stringify(model)
      );

      this.models.set(modelId, model);
      return model;
    } catch (error) {
      console.error('Error training collaborative filtering model:', error);
      throw new Error('Model training failed');
    }
  }

  /**
   * Generate course recommendations using trained models
   */
  async generateCourseRecommendations(
    userProfile: UserProfile,
    availableCourses: CourseMetadata[],
    request: RecommendationRequest
  ): Promise<Recommendation[]> {
    try {
      const recommendations: Recommendation[] = [];

      // Get user features
      const userFeatures = await this.extractUserFeatures(userProfile);
      
      // Generate predictions for each course
      for (const course of availableCourses) {
        const itemFeatures = await this.extractItemFeatures(course);
        
        // Use multiple models for ensemble prediction
        const predictions = await Promise.all([
          this.predictWithCollaborativeFiltering(userProfile.id, course.id),
          this.predictWithContentBasedFiltering(userFeatures, itemFeatures),
          this.predictWithGeminiAI(userProfile, course, request.context)
        ]);

        // Ensemble prediction with weighted average
        const weights = [0.4, 0.3, 0.3]; // CF, Content-based, Gemini AI
        const ensembleScore = predictions.reduce((sum, pred, idx) => 
          sum + (pred.score * weights[idx]), 0
        );

        const confidence = predictions.reduce((sum, pred) => 
          sum + pred.confidence, 0
        ) / predictions.length;

        if (ensembleScore > 0.5) { // Threshold for recommendations
          const recommendation: Recommendation = {
            id: `rec_${userProfile.id}_${course.id}_${Date.now()}`,
            itemId: course.id,
            itemType: 'course',
            score: ensembleScore,
            confidence,
            reasoning: {
              primaryFactors: [
                {
                  factor: 'User Interest Alignment',
                  weight: 0.4,
                  contribution: predictions[1].score * 0.4,
                  description: 'Based on user preferences and quiz results'
                },
                {
                  factor: 'Similar User Behavior',
                  weight: 0.3,
                  contribution: predictions[0].score * 0.3,
                  description: 'Users with similar profiles liked this course'
                },
                {
                  factor: 'AI Analysis',
                  weight: 0.3,
                  contribution: predictions[2].score * 0.3,
                  description: 'Gemini AI assessment of course fit'
                }
              ],
              secondaryFactors: [],
              userMatchScore: predictions[1].score,
              contentMatchScore: predictions[1].score,
              popularityScore: course.ratings.overall / 5,
              noveltyScore: this.calculateNoveltyScore(userProfile, course),
              explanation: `This course matches your interests in ${userProfile.preferences.subjects.join(', ')} and aligns with your career goals.`,
              geminiInsights: predictions[2].features?.geminiInsights
            },
            metadata: course,
            personalizedFeatures: await this.generatePersonalizedFeatures(userProfile, course),
            alternatives: [],
            timestamp: new Date(),
            algorithmUsed: 'hybrid',
            abTestGroup: request.context.sessionId ? 
              await this.getABTestGroup(request.context.sessionId) : undefined
          };

          recommendations.push(recommendation);
        }
      }

      // Sort by score and apply diversity
      const sortedRecommendations = recommendations
        .sort((a, b) => b.score - a.score)
        .slice(0, request.limit);

      return await this.applyDiversityFiltering(sortedRecommendations);
    } catch (error) {
      console.error('Error generating recommendations:', error);
      return [];
    }
  }

  /**
   * Predict with collaborative filtering
   */
  private async predictWithCollaborativeFiltering(
    userId: string,
    itemId: string
  ): Promise<ModelPrediction> {
    try {
      // Find the best CF model
      const cfModels = Array.from(this.models.values())
        .filter(m => m.type === 'collaborative_filtering' && m.status === 'ready')
        .sort((a, b) => b.accuracy.accuracy - a.accuracy.accuracy);

      if (cfModels.length === 0) {
        return { itemId, score: 0.5, confidence: 0.3, features: {} };
      }

      const model = cfModels[0];
      
      // Get user and item matrices
      const userMatrixData = await this.redis.get(`model:${model.id}:user_matrix`);
      const itemMatrixData = await this.redis.get(`model:${model.id}:item_matrix`);

      if (!userMatrixData || !itemMatrixData) {
        return { itemId, score: 0.5, confidence: 0.3, features: {} };
      }

      const userMatrix = JSON.parse(userMatrixData);
      const itemMatrix = JSON.parse(itemMatrixData);

      // Calculate prediction using dot product
      const userVector = userMatrix[userId] || new Array(50).fill(0);
      const itemVector = itemMatrix[itemId] || new Array(50).fill(0);

      const score = userVector.reduce((sum: number, val: number, idx: number) => 
        sum + (val * itemVector[idx]), 0
      );

      // Normalize score to 0-1 range
      const normalizedScore = Math.max(0, Math.min(1, (score + 1) / 2));

      return {
        itemId,
        score: normalizedScore,
        confidence: 0.8,
        features: { collaborative_score: score }
      };
    } catch (error) {
      console.error('CF prediction error:', error);
      return { itemId, score: 0.5, confidence: 0.3, features: {} };
    }
  }

  /**
   * Predict with content-based filtering
   */
  private async predictWithContentBasedFiltering(
    userFeatures: number[],
    itemFeatures: number[]
  ): Promise<ModelPrediction> {
    try {
      // Calculate cosine similarity
      const dotProduct = userFeatures.reduce((sum, val, idx) => 
        sum + (val * itemFeatures[idx]), 0
      );
      
      const userMagnitude = Math.sqrt(userFeatures.reduce((sum, val) => sum + val * val, 0));
      const itemMagnitude = Math.sqrt(itemFeatures.reduce((sum, val) => sum + val * val, 0));
      
      const similarity = dotProduct / (userMagnitude * itemMagnitude);
      const normalizedScore = Math.max(0, Math.min(1, (similarity + 1) / 2));

      return {
        itemId: 'content_based',
        score: normalizedScore,
        confidence: 0.7,
        features: { 
          cosine_similarity: similarity,
          user_magnitude: userMagnitude,
          item_magnitude: itemMagnitude
        }
      };
    } catch (error) {
      console.error('Content-based prediction error:', error);
      return { itemId: 'content_based', score: 0.5, confidence: 0.3, features: {} };
    }
  }

  /**
   * Predict with Gemini AI
   */
  private async predictWithGeminiAI(
    userProfile: UserProfile,
    course: CourseMetadata,
    context: any
  ): Promise<ModelPrediction> {
    try {
      const request: GeminiRecommendationRequest = {
        userProfile,
        context,
        availableItems: [course],
        requestType: 'recommendation'
      };

      const prompt = this.buildGeminiPrompt(userProfile, course);
      
      const response = await axios.post(
        `${this.geminiApiUrl}/models/gemini-pro:generateContent`,
        {
          contents: [{
            parts: [{ text: prompt }]
          }]
        },
        {
          headers: {
            'Authorization': `Bearer ${this.geminiApiKey}`,
            'Content-Type': 'application/json'
          },
          timeout: 10000
        }
      );

      const aiResponse = response.data.candidates[0].content.parts[0].text;
      const score = this.parseGeminiScore(aiResponse);
      const insights = this.parseGeminiInsights(aiResponse);

      return {
        itemId: course.id,
        score: Math.max(0, Math.min(1, score)),
        confidence: 0.9,
        features: { 
          gemini_score: score,
          geminiInsights: insights
        }
      };
    } catch (error) {
      console.error('Gemini AI prediction error:', error);
      return { 
        itemId: course.id, 
        score: 0.5, 
        confidence: 0.3, 
        features: {} 
      };
    }
  }

  /**
   * Extract user features from profile
   */
  private async extractUserFeatures(userProfile: UserProfile): Promise<number[]> {
    const features: number[] = [];

    // Subject preferences (one-hot encoding)
    const allSubjects = ['mathematics', 'science', 'technology', 'arts', 'business', 'social_science'];
    allSubjects.forEach(subject => {
      features.push(userProfile.preferences.subjects.includes(subject) ? 1 : 0);
    });

    // Career field preferences
    const careerFields = ['engineering', 'medicine', 'business', 'arts', 'research', 'education'];
    careerFields.forEach(field => {
      features.push(userProfile.preferences.careerFields.includes(field) ? 1 : 0);
    });

    // Academic performance (normalized GPA)
    const avgGpa = userProfile.academicHistory.length > 0 ?
      userProfile.academicHistory.reduce((sum, record) => 
        sum + (record.gpa / record.maxGpa), 0
      ) / userProfile.academicHistory.length : 0.5;
    features.push(avgGpa);

    // Quiz scores (personality traits)
    if (userProfile.quizResults.length > 0) {
      const latestQuiz = userProfile.quizResults[userProfile.quizResults.length - 1];
      latestQuiz.scores.forEach(score => {
        features.push(score.score / 100); // Normalize to 0-1
      });
    } else {
      // Default values if no quiz results
      features.push(...new Array(10).fill(0.5));
    }

    // Demographics
    features.push(userProfile.demographics.age / 100); // Normalize age
    features.push(userProfile.demographics.gender === 'male' ? 1 : 0);
    features.push(userProfile.demographics.gender === 'female' ? 1 : 0);

    // Budget preference (normalized)
    features.push(userProfile.preferences.budgetRange.max / 1000000); // Normalize to millions

    return features;
  }

  /**
   * Extract item features from course metadata
   */
  private async extractItemFeatures(course: CourseMetadata): Promise<number[]> {
    const features: number[] = [];

    // Category encoding
    const categories = ['technology', 'business', 'arts', 'science', 'engineering', 'medicine'];
    categories.forEach(cat => {
      features.push(course.category.toLowerCase().includes(cat) ? 1 : 0);
    });

    // Difficulty level
    features.push(course.level === 'beginner' ? 1 : 0);
    features.push(course.level === 'intermediate' ? 1 : 0);
    features.push(course.level === 'advanced' ? 1 : 0);

    // Format
    features.push(course.format === 'online' ? 1 : 0);
    features.push(course.format === 'offline' ? 1 : 0);
    features.push(course.format === 'hybrid' ? 1 : 0);

    // Ratings and popularity
    features.push(course.ratings.overall / 5); // Normalize rating
    features.push(Math.log(course.ratings.totalReviews + 1) / 10); // Log-normalized review count

    // Duration (normalized)
    features.push(Math.min(1, course.duration / 1000)); // Normalize to max 1000 hours

    // Price (normalized)
    features.push(Math.min(1, course.pricing.amount / 100000)); // Normalize to max 100k

    // Skills count
    features.push(Math.min(1, course.skills.length / 20)); // Normalize to max 20 skills

    return features;
  }

  /**
   * Perform matrix factorization using SVD
   */
  private async performMatrixFactorization(
    interactions: InteractionMatrix,
    params: Record<string, any>
  ): Promise<{ userMatrix: Record<string, number[]>; itemMatrix: Record<string, number[]> }> {
    // Simplified SVD implementation
    // In production, use libraries like ml-matrix or TensorFlow.js
    
    const userIds = Object.keys(interactions);
    const itemIds = Array.from(new Set(
      Object.values(interactions).flatMap(userInteractions => Object.keys(userInteractions))
    ));

    const factors = params.factors;
    const userMatrix: Record<string, number[]> = {};
    const itemMatrix: Record<string, number[]> = {};

    // Initialize matrices with random values
    userIds.forEach(userId => {
      userMatrix[userId] = Array.from({ length: factors }, () => Math.random() * 0.1);
    });

    itemIds.forEach(itemId => {
      itemMatrix[itemId] = Array.from({ length: factors }, () => Math.random() * 0.1);
    });

    // Simplified gradient descent
    for (let iter = 0; iter < params.iterations; iter++) {
      for (const userId of userIds) {
        for (const itemId of Object.keys(interactions[userId])) {
          const rating = interactions[userId][itemId];
          const prediction = userMatrix[userId].reduce((sum, val, idx) => 
            sum + val * itemMatrix[itemId][idx], 0
          );
          
          const error = rating - prediction;
          
          // Update factors
          for (let f = 0; f < factors; f++) {
            const userFactor = userMatrix[userId][f];
            const itemFactor = itemMatrix[itemId][f];
            
            userMatrix[userId][f] += params.learningRate * 
              (error * itemFactor - params.regularization * userFactor);
            itemMatrix[itemId][f] += params.learningRate * 
              (error * userFactor - params.regularization * itemFactor);
          }
        }
      }
    }

    return { userMatrix, itemMatrix };
  }

  /**
   * Evaluate model performance
   */
  private async evaluateModel(
    userMatrix: Record<string, number[]>,
    itemMatrix: Record<string, number[]>,
    testData: InteractionMatrix
  ): Promise<ModelMetrics> {
    let totalError = 0;
    let totalPredictions = 0;
    let correctPredictions = 0;

    for (const userId of Object.keys(testData)) {
      for (const itemId of Object.keys(testData[userId])) {
        if (userMatrix[userId] && itemMatrix[itemId]) {
          const actualRating = testData[userId][itemId];
          const predictedRating = userMatrix[userId].reduce((sum, val, idx) => 
            sum + val * itemMatrix[itemId][idx], 0
          );

          totalError += Math.pow(actualRating - predictedRating, 2);
          totalPredictions++;

          // Binary classification accuracy (rating > 3.5 as positive)
          const actualBinary = actualRating > 3.5 ? 1 : 0;
          const predictedBinary = predictedRating > 3.5 ? 1 : 0;
          if (actualBinary === predictedBinary) {
            correctPredictions++;
          }
        }
      }
    }

    const rmse = Math.sqrt(totalError / totalPredictions);
    const accuracy = correctPredictions / totalPredictions;

    return {
      accuracy,
      precision: 0.75, // Placeholder - would calculate from confusion matrix
      recall: 0.70,    // Placeholder
      f1Score: 0.72,   // Placeholder
      auc: 0.80,       // Placeholder
      ndcg: 0.85,      // Placeholder
      map: 0.78,       // Placeholder
      coverage: 0.60,  // Placeholder
      diversity: 0.45, // Placeholder
      novelty: 0.35    // Placeholder
    };
  }

  /**
   * Build Gemini AI prompt for course recommendation
   */
  private buildGeminiPrompt(userProfile: UserProfile, course: CourseMetadata): string {
    return `
As an AI career counselor, analyze how well this course matches the user's profile and provide a recommendation score from 0.0 to 1.0.

User Profile:
- Subjects of Interest: ${userProfile.preferences.subjects.join(', ')}
- Career Fields: ${userProfile.preferences.careerFields.join(', ')}
- Academic Level: ${userProfile.academicHistory.map(h => h.level).join(', ')}
- Budget Range: ${userProfile.preferences.budgetRange.min} - ${userProfile.preferences.budgetRange.max} ${userProfile.preferences.budgetRange.currency}
- Learning Style: ${userProfile.preferences.learningStyle}
- Goals: ${userProfile.goals.map(g => g.field + ' - ' + g.role).join(', ')}

Course Details:
- Title: ${course.title}
- Category: ${course.category}
- Level: ${course.level}
- Duration: ${course.duration} hours
- Price: ${course.pricing.amount} ${course.pricing.currency}
- Skills: ${course.skills.map(s => s.name).join(', ')}
- Rating: ${course.ratings.overall}/5 (${course.ratings.totalReviews} reviews)

Please provide:
1. A recommendation score (0.0-1.0)
2. Key reasons for the recommendation
3. Potential concerns or limitations
4. How this course aligns with their career goals

Format your response as:
SCORE: [0.0-1.0]
REASONS: [bullet points]
CONCERNS: [bullet points]
ALIGNMENT: [explanation]
`;
  }

  /**
   * Parse Gemini AI response for score
   */
  private parseGeminiScore(response: string): number {
    const scoreMatch = response.match(/SCORE:\s*([\d.]+)/i);
    if (scoreMatch) {
      return parseFloat(scoreMatch[1]);
    }
    
    // Fallback: look for any decimal number between 0 and 1
    const numberMatch = response.match(/([0]\.\d+|1\.0)/);
    if (numberMatch) {
      return parseFloat(numberMatch[1]);
    }
    
    return 0.5; // Default score
  }

  /**
   * Parse Gemini AI insights
   */
  private parseGeminiInsights(response: string): string {
    const sections = response.split(/(?:REASONS:|CONCERNS:|ALIGNMENT:)/i);
    return sections.slice(1).join('\n').trim();
  }

  /**
   * Calculate sparsity of interaction matrix
   */
  private calculateSparsity(interactions: InteractionMatrix): number {
    const totalUsers = Object.keys(interactions).length;
    const totalItems = new Set(
      Object.values(interactions).flatMap(userInteractions => Object.keys(userInteractions))
    ).size;
    const totalPossibleInteractions = totalUsers * totalItems;
    const actualInteractions = Object.values(interactions)
      .reduce((sum, userInteractions) => sum + Object.keys(userInteractions).length, 0);
    
    return 1 - (actualInteractions / totalPossibleInteractions);
  }

  /**
   * Calculate novelty score for a course
   */
  private calculateNoveltyScore(userProfile: UserProfile, course: CourseMetadata): number {
    // Check if user has interacted with similar courses
    const similarInteractions = userProfile.interactions.filter(interaction => 
      interaction.itemType === 'course' && 
      interaction.type === 'view'
    ).length;

    // Higher novelty for courses in areas user hasn't explored much
    const categoryExploration = userProfile.interactions.filter(interaction =>
      interaction.context?.category === course.category
    ).length;

    return Math.max(0, 1 - (categoryExploration / 10)); // Normalize to 0-1
  }

  /**
   * Generate personalized features for recommendation
   */
  private async generatePersonalizedFeatures(
    userProfile: UserProfile,
    course: CourseMetadata
  ): Promise<any[]> {
    const features = [];

    // Budget fit
    if (course.pricing.amount <= userProfile.preferences.budgetRange.max) {
      features.push({
        feature: 'Budget Friendly',
        value: 'Within your budget range',
        relevanceScore: 0.8,
        explanation: `This course costs ${course.pricing.amount} ${course.pricing.currency}, which fits your budget of up to ${userProfile.preferences.budgetRange.max} ${userProfile.preferences.budgetRange.currency}`
      });
    }

    // Time commitment match
    if (course.schedule.timeCommitment <= 20 && userProfile.preferences.timeCommitment === 'part-time') {
      features.push({
        feature: 'Time Flexible',
        value: `${course.schedule.timeCommitment} hours/week`,
        relevanceScore: 0.7,
        explanation: 'Matches your preference for part-time study'
      });
    }

    // Skill alignment
    const alignedSkills = course.skills.filter(skill =>
      userProfile.preferences.subjects.some(subject =>
        skill.name.toLowerCase().includes(subject.toLowerCase())
      )
    );

    if (alignedSkills.length > 0) {
      features.push({
        feature: 'Skill Match',
        value: alignedSkills.map(s => s.name).join(', '),
        relevanceScore: 0.9,
        explanation: `Teaches skills in your areas of interest: ${alignedSkills.map(s => s.name).join(', ')}`
      });
    }

    return features;
  }

  /**
   * Apply diversity filtering to recommendations
   */
  private async applyDiversityFiltering(recommendations: Recommendation[]): Promise<Recommendation[]> {
    const diverseRecommendations: Recommendation[] = [];
    const seenCategories = new Set<string>();
    const maxPerCategory = 2;

    // First pass: ensure category diversity
    for (const rec of recommendations) {
      const category = rec.metadata.category;
      const categoryCount = Array.from(seenCategories).filter(c => c === category).length;
      
      if (categoryCount < maxPerCategory) {
        diverseRecommendations.push(rec);
        seenCategories.add(category);
      }
    }

    // Second pass: fill remaining slots with highest scores
    const remaining = recommendations.filter(rec => !diverseRecommendations.includes(rec));
    diverseRecommendations.push(...remaining.slice(0, Math.max(0, 10 - diverseRecommendations.length)));

    return diverseRecommendations;
  }

  /**
   * Get A/B test group for user
   */
  private async getABTestGroup(sessionId: string): Promise<string | undefined> {
    try {
      const testGroup = await this.redis.get(`ab_test:${sessionId}`);
      return testGroup || undefined;
    } catch (error) {
      return undefined;
    }
  }
}
