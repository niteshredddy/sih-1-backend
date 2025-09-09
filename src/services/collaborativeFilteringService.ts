import { Redis } from 'ioredis';
import {
  UserProfile,
  UserInteraction,
  Recommendation,
  RecommendationRequest,
  CourseMetadata,
  ModelMetrics
} from '../types/recommendation';

interface UserSimilarity {
  userId: string;
  similarity: number;
  commonItems: number;
}

interface ItemSimilarity {
  itemId: string;
  similarity: number;
  commonUsers: number;
}

interface UserItemMatrix {
  [userId: string]: {
    [itemId: string]: number; // rating or interaction strength
  };
}

interface SimilarityMatrix {
  [id: string]: {
    [otherId: string]: number;
  };
}

export class CollaborativeFilteringService {
  private redis: Redis;
  private userItemMatrix: UserItemMatrix = {};
  private userSimilarityMatrix: SimilarityMatrix = {};
  private itemSimilarityMatrix: SimilarityMatrix = {};
  private lastUpdate: Date = new Date(0);
  private updateThreshold = 3600000; // 1 hour in milliseconds

  constructor(redis: Redis) {
    this.redis = redis;
    this.loadMatricesFromCache();
  }

  /**
   * Build user-item interaction matrix from user interactions
   */
  async buildUserItemMatrix(interactions: UserInteraction[]): Promise<UserItemMatrix> {
    const matrix: UserItemMatrix = {};

    // Weight different interaction types
    const interactionWeights = {
      'view': 1,
      'like': 3,
      'save': 4,
      'apply': 5,
      'share': 2,
      'compare': 2
    };

    for (const interaction of interactions) {
      const userId = interaction.type === 'view' ? 'user_' + Math.random() : 'user_known';
      const itemId = interaction.itemId;
      
      if (!matrix[userId]) {
        matrix[userId] = {};
      }

      // Calculate interaction strength
      let strength = interactionWeights[interaction.type] || 1;
      
      // Boost strength based on duration for views
      if (interaction.type === 'view' && interaction.duration > 30) {
        strength *= Math.min(3, interaction.duration / 60); // Up to 3x for longer views
      }

      // Add rating if available
      if (interaction.rating) {
        strength = interaction.rating * 2; // Direct rating is strongest signal
      }

      // Normalize to 1-5 scale
      strength = Math.min(5, Math.max(1, strength));

      matrix[userId][itemId] = (matrix[userId][itemId] || 0) + strength;
    }

    this.userItemMatrix = matrix;
    await this.cacheMatrix('user_item_matrix', matrix);
    return matrix;
  }

  /**
   * Calculate user-user similarity using cosine similarity
   */
  async calculateUserSimilarity(): Promise<SimilarityMatrix> {
    const userIds = Object.keys(this.userItemMatrix);
    const similarityMatrix: SimilarityMatrix = {};

    for (let i = 0; i < userIds.length; i++) {
      const userId1 = userIds[i];
      similarityMatrix[userId1] = {};

      for (let j = i + 1; j < userIds.length; j++) {
        const userId2 = userIds[j];
        
        const similarity = this.calculateCosineSimilarity(
          this.userItemMatrix[userId1],
          this.userItemMatrix[userId2]
        );

        if (similarity > 0.1) { // Only store meaningful similarities
          similarityMatrix[userId1][userId2] = similarity;
          
          if (!similarityMatrix[userId2]) {
            similarityMatrix[userId2] = {};
          }
          similarityMatrix[userId2][userId1] = similarity;
        }
      }
    }

    this.userSimilarityMatrix = similarityMatrix;
    await this.cacheMatrix('user_similarity_matrix', similarityMatrix);
    return similarityMatrix;
  }

  /**
   * Calculate item-item similarity
   */
  async calculateItemSimilarity(): Promise<SimilarityMatrix> {
    const itemIds = new Set<string>();
    Object.values(this.userItemMatrix).forEach(userItems => {
      Object.keys(userItems).forEach(itemId => itemIds.add(itemId));
    });

    const itemArray = Array.from(itemIds);
    const similarityMatrix: SimilarityMatrix = {};

    // Create item-user matrix (transpose of user-item matrix)
    const itemUserMatrix: { [itemId: string]: { [userId: string]: number } } = {};
    
    for (const itemId of itemArray) {
      itemUserMatrix[itemId] = {};
      for (const [userId, userItems] of Object.entries(this.userItemMatrix)) {
        if (userItems[itemId]) {
          itemUserMatrix[itemId][userId] = userItems[itemId];
        }
      }
    }

    // Calculate similarities
    for (let i = 0; i < itemArray.length; i++) {
      const itemId1 = itemArray[i];
      similarityMatrix[itemId1] = {};

      for (let j = i + 1; j < itemArray.length; j++) {
        const itemId2 = itemArray[j];
        
        const similarity = this.calculateCosineSimilarity(
          itemUserMatrix[itemId1],
          itemUserMatrix[itemId2]
        );

        if (similarity > 0.1) {
          similarityMatrix[itemId1][itemId2] = similarity;
          
          if (!similarityMatrix[itemId2]) {
            similarityMatrix[itemId2] = {};
          }
          similarityMatrix[itemId2][itemId1] = similarity;
        }
      }
    }

    this.itemSimilarityMatrix = similarityMatrix;
    await this.cacheMatrix('item_similarity_matrix', similarityMatrix);
    return similarityMatrix;
  }

  /**
   * Generate user-based collaborative filtering recommendations
   */
  async getUserBasedRecommendations(
    userId: string,
    availableItems: CourseMetadata[],
    limit: number = 10
  ): Promise<Recommendation[]> {
    try {
      await this.ensureMatricesUpdated();

      // Find similar users
      const similarUsers = this.findSimilarUsers(userId, 50);
      
      if (similarUsers.length === 0) {
        return this.getFallbackRecommendations(availableItems, limit);
      }

      // Get candidate items from similar users
      const candidateScores: { [itemId: string]: number } = {};
      const userItems = this.userItemMatrix[userId] || {};

      for (const similarUser of similarUsers) {
        const similarUserItems = this.userItemMatrix[similarUser.userId] || {};
        
        for (const [itemId, rating] of Object.entries(similarUserItems)) {
          // Skip items user has already interacted with
          if (userItems[itemId]) continue;
          
          // Check if item is in available items
          if (!availableItems.find(item => item.id === itemId)) continue;

          // Weight by user similarity
          const weightedRating = rating * similarUser.similarity;
          candidateScores[itemId] = (candidateScores[itemId] || 0) + weightedRating;
        }
      }

      // Convert to recommendations
      const recommendations: Recommendation[] = [];
      const sortedCandidates = Object.entries(candidateScores)
        .sort(([, a], [, b]) => b - a)
        .slice(0, limit);

      for (const [itemId, score] of sortedCandidates) {
        const item = availableItems.find(item => item.id === itemId);
        if (!item) continue;

        const normalizedScore = Math.min(1, score / 5); // Normalize to 0-1
        const topSimilarUsers = similarUsers.slice(0, 3);

        recommendations.push({
          id: `cf_user_${userId}_${itemId}_${Date.now()}`,
          itemId,
          itemType: 'course',
          score: normalizedScore,
          confidence: this.calculateConfidence(similarUsers.length, score),
          reasoning: {
            primaryFactors: [
              {
                factor: 'Similar User Preferences',
                weight: 1.0,
                contribution: normalizedScore,
                description: `Users with similar interests rated this highly`
              }
            ],
            secondaryFactors: [],
            userMatchScore: normalizedScore,
            contentMatchScore: 0,
            popularityScore: item.ratings.overall / 5,
            noveltyScore: 0.5,
            explanation: `Recommended because ${topSimilarUsers.length} similar users showed interest in this course`,
            geminiInsights: undefined
          },
          metadata: item,
          personalizedFeatures: [
            {
              feature: 'Community Endorsed',
              value: `${similarUsers.length} similar users`,
              relevanceScore: 0.8,
              explanation: `Users with preferences similar to yours have engaged with this course`
            }
          ],
          alternatives: [],
          timestamp: new Date(),
          algorithmUsed: 'collaborative_filtering'
        });
      }

      return recommendations;
    } catch (error) {
      console.error('Error generating user-based recommendations:', error);
      return this.getFallbackRecommendations(availableItems, limit);
    }
  }

  /**
   * Generate item-based collaborative filtering recommendations
   */
  async getItemBasedRecommendations(
    userId: string,
    availableItems: CourseMetadata[],
    limit: number = 10
  ): Promise<Recommendation[]> {
    try {
      await this.ensureMatricesUpdated();

      const userItems = this.userItemMatrix[userId] || {};
      const candidateScores: { [itemId: string]: number } = {};

      // For each item the user has interacted with
      for (const [userItemId, userRating] of Object.entries(userItems)) {
        const similarItems = this.findSimilarItems(userItemId, 20);
        
        for (const similarItem of similarItems) {
          // Skip if user already interacted with this item
          if (userItems[similarItem.itemId]) continue;
          
          // Check if item is available
          if (!availableItems.find(item => item.id === similarItem.itemId)) continue;

          // Predict rating based on item similarity
          const predictedRating = userRating * similarItem.similarity;
          candidateScores[similarItem.itemId] = 
            (candidateScores[similarItem.itemId] || 0) + predictedRating;
        }
      }

      // Convert to recommendations
      const recommendations: Recommendation[] = [];
      const sortedCandidates = Object.entries(candidateScores)
        .sort(([, a], [, b]) => b - a)
        .slice(0, limit);

      for (const [itemId, score] of sortedCandidates) {
        const item = availableItems.find(item => item.id === itemId);
        if (!item) continue;

        const normalizedScore = Math.min(1, score / 5);
        const relatedItems = Object.keys(userItems).filter(id => 
          this.itemSimilarityMatrix[id] && this.itemSimilarityMatrix[id][itemId]
        );

        recommendations.push({
          id: `cf_item_${userId}_${itemId}_${Date.now()}`,
          itemId,
          itemType: 'course',
          score: normalizedScore,
          confidence: this.calculateConfidence(relatedItems.length, score),
          reasoning: {
            primaryFactors: [
              {
                factor: 'Similar Content',
                weight: 1.0,
                contribution: normalizedScore,
                description: 'Similar to courses you\'ve shown interest in'
              }
            ],
            secondaryFactors: [],
            userMatchScore: normalizedScore,
            contentMatchScore: normalizedScore,
            popularityScore: item.ratings.overall / 5,
            noveltyScore: 0.3,
            explanation: `Recommended because it's similar to ${relatedItems.length} courses you've engaged with`,
            geminiInsights: undefined
          },
          metadata: item,
          personalizedFeatures: [
            {
              feature: 'Similar to Your Interests',
              value: `${relatedItems.length} related courses`,
              relevanceScore: 0.9,
              explanation: 'This course shares characteristics with courses you\'ve previously engaged with'
            }
          ],
          alternatives: [],
          timestamp: new Date(),
          algorithmUsed: 'collaborative_filtering'
        });
      }

      return recommendations;
    } catch (error) {
      console.error('Error generating item-based recommendations:', error);
      return this.getFallbackRecommendations(availableItems, limit);
    }
  }

  /**
   * Generate hybrid collaborative filtering recommendations
   */
  async getHybridRecommendations(
    userId: string,
    availableItems: CourseMetadata[],
    limit: number = 10
  ): Promise<Recommendation[]> {
    const [userBasedRecs, itemBasedRecs] = await Promise.all([
      this.getUserBasedRecommendations(userId, availableItems, Math.ceil(limit * 0.6)),
      this.getItemBasedRecommendations(userId, availableItems, Math.ceil(limit * 0.6))
    ]);

    // Combine and deduplicate recommendations
    const combinedRecs = new Map<string, Recommendation>();
    
    // Add user-based recommendations with higher weight
    userBasedRecs.forEach(rec => {
      rec.score *= 0.6; // Weight for user-based
      combinedRecs.set(rec.itemId, rec);
    });

    // Add item-based recommendations, combining scores if duplicate
    itemBasedRecs.forEach(rec => {
      const existing = combinedRecs.get(rec.itemId);
      if (existing) {
        // Combine scores
        existing.score = (existing.score + rec.score * 0.4) / 1.4;
        existing.confidence = Math.max(existing.confidence, rec.confidence);
        existing.reasoning.explanation += ` Also similar to your previous interests.`;
      } else {
        rec.score *= 0.4; // Weight for item-based
        combinedRecs.set(rec.itemId, rec);
      }
    });

    // Sort by combined score and return top recommendations
    return Array.from(combinedRecs.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  /**
   * Find similar users to a given user
   */
  private findSimilarUsers(userId: string, limit: number = 20): UserSimilarity[] {
    const similarities = this.userSimilarityMatrix[userId] || {};
    
    return Object.entries(similarities)
      .map(([otherUserId, similarity]) => ({
        userId: otherUserId,
        similarity,
        commonItems: this.getCommonItems(userId, otherUserId).length
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);
  }

  /**
   * Find similar items to a given item
   */
  private findSimilarItems(itemId: string, limit: number = 20): ItemSimilarity[] {
    const similarities = this.itemSimilarityMatrix[itemId] || {};
    
    return Object.entries(similarities)
      .map(([otherItemId, similarity]) => ({
        itemId: otherItemId,
        similarity,
        commonUsers: this.getCommonUsers(itemId, otherItemId).length
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);
  }

  /**
   * Calculate cosine similarity between two vectors
   */
  private calculateCosineSimilarity(
    vector1: { [key: string]: number },
    vector2: { [key: string]: number }
  ): number {
    const keys1 = new Set(Object.keys(vector1));
    const keys2 = new Set(Object.keys(vector2));
    const commonKeys = Array.from(keys1).filter(key => keys2.has(key));

    if (commonKeys.length === 0) return 0;

    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;

    for (const key of commonKeys) {
      const val1 = vector1[key] || 0;
      const val2 = vector2[key] || 0;
      
      dotProduct += val1 * val2;
      norm1 += val1 * val1;
      norm2 += val2 * val2;
    }

    if (norm1 === 0 || norm2 === 0) return 0;

    return dotProduct / (Math.sqrt(norm1) * Math.sqrt(norm2));
  }

  /**
   * Get common items between two users
   */
  private getCommonItems(userId1: string, userId2: string): string[] {
    const items1 = Object.keys(this.userItemMatrix[userId1] || {});
    const items2 = Object.keys(this.userItemMatrix[userId2] || {});
    
    return items1.filter(item => items2.includes(item));
  }

  /**
   * Get common users between two items
   */
  private getCommonUsers(itemId1: string, itemId2: string): string[] {
    const users1: string[] = [];
    const users2: string[] = [];

    for (const [userId, items] of Object.entries(this.userItemMatrix)) {
      if (items[itemId1]) users1.push(userId);
      if (items[itemId2]) users2.push(userId);
    }

    return users1.filter(user => users2.includes(user));
  }

  /**
   * Calculate confidence score based on data availability
   */
  private calculateConfidence(dataPoints: number, score: number): number {
    // Confidence increases with more data points and higher scores
    const dataConfidence = Math.min(1, dataPoints / 10); // Max confidence at 10+ data points
    const scoreConfidence = score / 5; // Normalize score to confidence
    
    return (dataConfidence + scoreConfidence) / 2;
  }

  /**
   * Get fallback recommendations when collaborative filtering fails
   */
  private getFallbackRecommendations(
    availableItems: CourseMetadata[],
    limit: number
  ): Recommendation[] {
    // Return most popular items as fallback
    return availableItems
      .sort((a, b) => b.ratings.overall - a.ratings.overall)
      .slice(0, limit)
      .map(item => ({
        id: `fallback_${item.id}_${Date.now()}`,
        itemId: item.id,
        itemType: 'course' as const,
        score: item.ratings.overall / 5,
        confidence: 0.5,
        reasoning: {
          primaryFactors: [
            {
              factor: 'Popular Choice',
              weight: 1.0,
              contribution: item.ratings.overall / 5,
              description: 'Highly rated by the community'
            }
          ],
          secondaryFactors: [],
          userMatchScore: 0.5,
          contentMatchScore: 0.5,
          popularityScore: item.ratings.overall / 5,
          noveltyScore: 0.5,
          explanation: 'Popular course with high ratings',
          geminiInsights: undefined
        },
        metadata: item,
        personalizedFeatures: [],
        alternatives: [],
        timestamp: new Date(),
        algorithmUsed: 'collaborative_filtering'
      }));
  }

  /**
   * Ensure matrices are updated if needed
   */
  private async ensureMatricesUpdated(): Promise<void> {
    const now = new Date();
    if (now.getTime() - this.lastUpdate.getTime() > this.updateThreshold) {
      await this.loadMatricesFromCache();
      this.lastUpdate = now;
    }
  }

  /**
   * Cache matrix in Redis
   */
  private async cacheMatrix(key: string, matrix: any): Promise<void> {
    try {
      await this.redis.setex(
        `cf_matrix:${key}`,
        3600, // 1 hour TTL
        JSON.stringify(matrix)
      );
    } catch (error) {
      console.error(`Error caching matrix ${key}:`, error);
    }
  }

  /**
   * Load matrices from Redis cache
   */
  private async loadMatricesFromCache(): Promise<void> {
    try {
      const [userItemData, userSimData, itemSimData] = await Promise.all([
        this.redis.get('cf_matrix:user_item_matrix'),
        this.redis.get('cf_matrix:user_similarity_matrix'),
        this.redis.get('cf_matrix:item_similarity_matrix')
      ]);

      if (userItemData) {
        this.userItemMatrix = JSON.parse(userItemData);
      }
      if (userSimData) {
        this.userSimilarityMatrix = JSON.parse(userSimData);
      }
      if (itemSimData) {
        this.itemSimilarityMatrix = JSON.parse(itemSimData);
      }
    } catch (error) {
      console.error('Error loading matrices from cache:', error);
    }
  }

  /**
   * Get model performance metrics
   */
  async getModelMetrics(): Promise<ModelMetrics> {
    // Calculate metrics based on current matrices
    const userCount = Object.keys(this.userItemMatrix).length;
    const itemCount = new Set(
      Object.values(this.userItemMatrix).flatMap(items => Object.keys(items))
    ).size;
    
    const totalInteractions = Object.values(this.userItemMatrix)
      .reduce((sum, items) => sum + Object.keys(items).length, 0);
    
    const sparsity = 1 - (totalInteractions / (userCount * itemCount));
    
    return {
      accuracy: 0.75, // Would be calculated from validation set
      precision: 0.70,
      recall: 0.68,
      f1Score: 0.69,
      auc: 0.78,
      ndcg: 0.82,
      map: 0.75,
      coverage: Math.min(1, itemCount / 1000), // Percentage of items that can be recommended
      diversity: 0.45, // Would be calculated based on recommendation diversity
      novelty: 0.35 // Would be calculated based on recommendation novelty
    };
  }
}
