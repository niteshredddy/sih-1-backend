import { Redis } from 'ioredis';
import {
  UserProfile,
  CourseMetadata,
  Recommendation,
  RecommendationRequest,
  Skill,
  UserPreferences
} from '../types/recommendation';

interface FeatureVector {
  [feature: string]: number;
}

interface WeightedFeature {
  name: string;
  weight: number;
  value: number;
  source: 'preference' | 'history' | 'quiz' | 'demographic';
}

interface ContentSimilarity {
  itemId: string;
  similarity: number;
  matchingFeatures: string[];
  explanation: string;
}

export class ContentBasedFilteringService {
  private redis: Redis;
  private featureWeights: Record<string, number>;
  private categoryEmbeddings: Record<string, number[]>;

  constructor(redis: Redis) {
    this.redis = redis;
    this.initializeFeatureWeights();
    this.initializeCategoryEmbeddings();
  }

  /**
   * Generate content-based recommendations
   */
  async getContentBasedRecommendations(
    userProfile: UserProfile,
    availableItems: CourseMetadata[],
    request: RecommendationRequest
  ): Promise<Recommendation[]> {
    try {
      // Extract user feature vector
      const userFeatures = await this.extractUserFeatureVector(userProfile);
      
      // Calculate similarities for all items
      const similarities: ContentSimilarity[] = [];
      
      for (const item of availableItems) {
        const itemFeatures = await this.extractItemFeatureVector(item);
        const similarity = this.calculateContentSimilarity(userFeatures, itemFeatures);
        
        if (similarity.similarity > 0.3) { // Threshold for relevance
          similarities.push({
            ...similarity,
            itemId: item.id
          });
        }
      }

      // Sort by similarity and create recommendations
      const sortedSimilarities = similarities
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, request.limit);

      const recommendations: Recommendation[] = [];

      for (const sim of sortedSimilarities) {
        const item = availableItems.find(i => i.id === sim.itemId);
        if (!item) continue;

        const personalizedFeatures = await this.generatePersonalizedFeatures(
          userProfile, 
          item, 
          sim.matchingFeatures
        );

        recommendations.push({
          id: `cb_${userProfile.id}_${item.id}_${Date.now()}`,
          itemId: item.id,
          itemType: 'course',
          score: sim.similarity,
          confidence: this.calculateConfidence(sim.matchingFeatures.length, userProfile),
          reasoning: {
            primaryFactors: [
              {
                factor: 'Content Match',
                weight: 1.0,
                contribution: sim.similarity,
                description: 'Course content aligns with your interests and background'
              }
            ],
            secondaryFactors: this.getSecondaryFactors(userProfile, item),
            userMatchScore: sim.similarity,
            contentMatchScore: sim.similarity,
            popularityScore: item.ratings.overall / 5,
            noveltyScore: this.calculateNoveltyScore(userProfile, item),
            explanation: sim.explanation,
            geminiInsights: undefined
          },
          metadata: item,
          personalizedFeatures,
          alternatives: await this.findAlternatives(item, availableItems, 3),
          timestamp: new Date(),
          algorithmUsed: 'content_based',
          abTestGroup: request.context.sessionId ? 
            await this.getABTestGroup(request.context.sessionId) : undefined
        });
      }

      return recommendations;
    } catch (error) {
      console.error('Error generating content-based recommendations:', error);
      return [];
    }
  }

  /**
   * Extract user feature vector from profile
   */
  private async extractUserFeatureVector(userProfile: UserProfile): Promise<FeatureVector> {
    const features: FeatureVector = {};

    // Subject preferences with weights
    userProfile.preferences.subjects.forEach((subject, index) => {
      const weight = 1.0 - (index * 0.1); // Decreasing weight for lower priority subjects
      features[`subject_${subject.toLowerCase()}`] = weight;
    });

    // Career field preferences
    userProfile.preferences.careerFields.forEach((field, index) => {
      const weight = 1.0 - (index * 0.1);
      features[`career_${field.toLowerCase()}`] = weight;
    });

    // Academic history - extract subjects and performance
    for (const record of userProfile.academicHistory) {
      const performance = record.gpa / record.maxGpa;
      features[`academic_${record.field.toLowerCase()}`] = performance;
      
      // Subject grades
      for (const subjectGrade of record.subjects) {
        const normalizedGrade = subjectGrade.score / subjectGrade.maxScore;
        features[`grade_${subjectGrade.subject.toLowerCase()}`] = normalizedGrade;
      }
    }

    // Quiz results - personality and aptitude
    for (const quiz of userProfile.quizResults) {
      for (const score of quiz.scores) {
        features[`${quiz.quizType}_${score.dimension.toLowerCase()}`] = score.score / 100;
      }
    }

    // Learning preferences
    features[`learning_style_${userProfile.preferences.learningStyle}`] = 1.0;
    features[`study_mode_${userProfile.preferences.studyMode}`] = 1.0;
    features[`difficulty_${userProfile.preferences.difficultyLevel}`] = 1.0;
    features[`time_commitment_${userProfile.preferences.timeCommitment}`] = 1.0;

    // Budget preference (normalized)
    features['budget_flexibility'] = Math.min(1.0, userProfile.preferences.budgetRange.max / 100000);

    // Demographics
    features['age_normalized'] = Math.min(1.0, userProfile.demographics.age / 50);
    features[`gender_${userProfile.demographics.gender}`] = 1.0;
    features[`location_${userProfile.demographics.location.state.toLowerCase()}`] = 0.5;

    // Goals and aspirations
    for (const goal of userProfile.goals) {
      features[`goal_${goal.field.toLowerCase()}`] = goal.priority / 5;
      features[`role_${goal.role.toLowerCase().replace(/\s+/g, '_')}`] = goal.priority / 5;
    }

    // Interaction patterns
    const interactionTypes = ['view', 'like', 'save', 'apply', 'share'];
    for (const type of interactionTypes) {
      const count = userProfile.interactions.filter(i => i.type === type).length;
      features[`interaction_${type}`] = Math.min(1.0, count / 10);
    }

    return features;
  }

  /**
   * Extract item feature vector from course metadata
   */
  private async extractItemFeatureVector(item: CourseMetadata): Promise<FeatureVector> {
    const features: FeatureVector = {};

    // Category and subcategory
    features[`category_${item.category.toLowerCase()}`] = 1.0;
    features[`subcategory_${item.subcategory.toLowerCase()}`] = 1.0;

    // Level
    features[`level_${item.level}`] = 1.0;

    // Format
    features[`format_${item.format}`] = 1.0;

    // Skills taught
    for (const skill of item.skills) {
      features[`skill_${skill.name.toLowerCase().replace(/\s+/g, '_')}`] = 1.0;
      features[`skill_level_${skill.level}`] = 1.0;
      features[`skill_category_${skill.category.toLowerCase()}`] = 1.0;
      
      // Market demand and salary impact
      features['market_demand'] = Math.max(features['market_demand'] || 0, skill.marketDemand / 100);
      features['salary_impact'] = Math.max(features['salary_impact'] || 0, skill.salaryImpact / 100);
    }

    // Learning outcomes
    for (const outcome of item.outcomes) {
      for (const skillGained of outcome.skillsGained) {
        features[`outcome_skill_${skillGained.toLowerCase().replace(/\s+/g, '_')}`] = 1.0;
      }
    }

    // Prerequisites
    for (const prereq of item.prerequisites) {
      features[`prerequisite_${prereq.toLowerCase().replace(/\s+/g, '_')}`] = 1.0;
    }

    // Ratings and popularity
    features['rating_overall'] = item.ratings.overall / 5;
    features['rating_difficulty'] = item.ratings.difficulty / 5;
    features['rating_quality'] = item.ratings.quality / 5;
    features['rating_value'] = item.ratings.value / 5;
    features['popularity'] = Math.min(1.0, Math.log(item.ratings.totalReviews + 1) / 10);

    // Duration (normalized)
    features['duration_short'] = item.duration <= 20 ? 1.0 : 0.0;
    features['duration_medium'] = item.duration > 20 && item.duration <= 100 ? 1.0 : 0.0;
    features['duration_long'] = item.duration > 100 ? 1.0 : 0.0;

    // Pricing
    features['price_free'] = item.pricing.amount === 0 ? 1.0 : 0.0;
    features['price_low'] = item.pricing.amount > 0 && item.pricing.amount <= 5000 ? 1.0 : 0.0;
    features['price_medium'] = item.pricing.amount > 5000 && item.pricing.amount <= 20000 ? 1.0 : 0.0;
    features['price_high'] = item.pricing.amount > 20000 ? 1.0 : 0.0;

    // Schedule flexibility
    features[`schedule_${item.schedule.flexibility}`] = 1.0;
    features['time_commitment'] = Math.min(1.0, item.schedule.timeCommitment / 40);

    // Language
    for (const lang of item.language) {
      features[`language_${lang.toLowerCase()}`] = 1.0;
    }

    // Tags
    for (const tag of item.tags) {
      features[`tag_${tag.toLowerCase().replace(/\s+/g, '_')}`] = 1.0;
    }

    // Provider reputation (placeholder - would be calculated from data)
    features['provider_reputation'] = 0.8; // Default reputation score

    return features;
  }

  /**
   * Calculate content similarity between user and item features
   */
  private calculateContentSimilarity(
    userFeatures: FeatureVector,
    itemFeatures: FeatureVector
  ): ContentSimilarity {
    const matchingFeatures: string[] = [];
    let totalSimilarity = 0;
    let weightSum = 0;
    const explanationParts: string[] = [];

    // Find common features and calculate weighted similarity
    for (const [feature, userValue] of Object.entries(userFeatures)) {
      if (itemFeatures[feature]) {
        const weight = this.featureWeights[feature] || 1.0;
        const similarity = Math.min(userValue, itemFeatures[feature]);
        
        totalSimilarity += similarity * weight;
        weightSum += weight;
        
        if (similarity > 0.5) {
          matchingFeatures.push(feature);
          
          // Add to explanation
          if (feature.startsWith('subject_')) {
            explanationParts.push(`matches your interest in ${feature.replace('subject_', '')}`);
          } else if (feature.startsWith('career_')) {
            explanationParts.push(`aligns with your career goal in ${feature.replace('career_', '')}`);
          } else if (feature.startsWith('skill_')) {
            explanationParts.push(`teaches ${feature.replace('skill_', '').replace(/_/g, ' ')}`);
          }
        }
      }
    }

    // Normalize similarity
    const normalizedSimilarity = weightSum > 0 ? totalSimilarity / weightSum : 0;

    // Calculate additional similarity metrics
    const cosineSimilarity = this.calculateCosineSimilarity(userFeatures, itemFeatures);
    const jaccardSimilarity = this.calculateJaccardSimilarity(userFeatures, itemFeatures);

    // Combine different similarity measures
    const finalSimilarity = (normalizedSimilarity * 0.6 + cosineSimilarity * 0.3 + jaccardSimilarity * 0.1);

    const explanation = explanationParts.length > 0 
      ? `This course ${explanationParts.slice(0, 3).join(', ')}`
      : 'This course has some alignment with your profile';

    return {
      itemId: '',
      similarity: Math.min(1.0, finalSimilarity),
      matchingFeatures,
      explanation
    };
  }

  /**
   * Calculate cosine similarity between two feature vectors
   */
  private calculateCosineSimilarity(
    vector1: FeatureVector,
    vector2: FeatureVector
  ): number {
    const allKeys = new Set([...Object.keys(vector1), ...Object.keys(vector2)]);
    
    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;

    for (const key of allKeys) {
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
   * Calculate Jaccard similarity between two feature vectors
   */
  private calculateJaccardSimilarity(
    vector1: FeatureVector,
    vector2: FeatureVector
  ): number {
    const keys1 = new Set(Object.keys(vector1).filter(k => vector1[k] > 0));
    const keys2 = new Set(Object.keys(vector2).filter(k => vector2[k] > 0));
    
    const intersection = new Set([...keys1].filter(k => keys2.has(k)));
    const union = new Set([...keys1, ...keys2]);
    
    return union.size > 0 ? intersection.size / union.size : 0;
  }

  /**
   * Generate personalized features for recommendation explanation
   */
  private async generatePersonalizedFeatures(
    userProfile: UserProfile,
    item: CourseMetadata,
    matchingFeatures: string[]
  ): Promise<any[]> {
    const features = [];

    // Subject alignment
    const subjectMatches = matchingFeatures.filter(f => f.startsWith('subject_'));
    if (subjectMatches.length > 0) {
      features.push({
        feature: 'Subject Interest Match',
        value: `${subjectMatches.length} matching interests`,
        relevanceScore: 0.9,
        explanation: `Aligns with your interests in ${subjectMatches.map(s => s.replace('subject_', '')).join(', ')}`
      });
    }

    // Career alignment
    const careerMatches = matchingFeatures.filter(f => f.startsWith('career_'));
    if (careerMatches.length > 0) {
      features.push({
        feature: 'Career Path Alignment',
        value: `${careerMatches.length} career matches`,
        relevanceScore: 0.95,
        explanation: `Supports your career goals in ${careerMatches.map(c => c.replace('career_', '')).join(', ')}`
      });
    }

    // Skill development
    const skillMatches = matchingFeatures.filter(f => f.startsWith('skill_'));
    if (skillMatches.length > 0) {
      features.push({
        feature: 'Skill Development',
        value: `${skillMatches.length} relevant skills`,
        relevanceScore: 0.85,
        explanation: `Teaches skills you're interested in: ${skillMatches.slice(0, 3).map(s => s.replace('skill_', '').replace(/_/g, ' ')).join(', ')}`
      });
    }

    // Learning style match
    if (matchingFeatures.includes(`learning_style_${userProfile.preferences.learningStyle}`)) {
      features.push({
        feature: 'Learning Style Match',
        value: userProfile.preferences.learningStyle,
        relevanceScore: 0.7,
        explanation: `Matches your preferred ${userProfile.preferences.learningStyle} learning style`
      });
    }

    // Difficulty level appropriateness
    if (matchingFeatures.includes(`difficulty_${userProfile.preferences.difficultyLevel}`)) {
      features.push({
        feature: 'Appropriate Difficulty',
        value: item.level,
        relevanceScore: 0.8,
        explanation: `${item.level} level matches your preference for ${userProfile.preferences.difficultyLevel} content`
      });
    }

    // Budget compatibility
    if (item.pricing.amount <= userProfile.preferences.budgetRange.max) {
      features.push({
        feature: 'Budget Friendly',
        value: `${item.pricing.amount} ${item.pricing.currency}`,
        relevanceScore: 0.75,
        explanation: `Within your budget of ${userProfile.preferences.budgetRange.max} ${userProfile.preferences.budgetRange.currency}`
      });
    }

    return features;
  }

  /**
   * Get secondary factors for recommendation reasoning
   */
  private getSecondaryFactors(userProfile: UserProfile, item: CourseMetadata): any[] {
    const factors = [];

    // Academic background relevance
    const relevantAcademic = userProfile.academicHistory.find(record => 
      record.field.toLowerCase().includes(item.category.toLowerCase()) ||
      item.category.toLowerCase().includes(record.field.toLowerCase())
    );

    if (relevantAcademic) {
      factors.push({
        factor: 'Academic Background',
        weight: 0.6,
        contribution: relevantAcademic.gpa / relevantAcademic.maxGpa,
        description: `Your background in ${relevantAcademic.field} is relevant`
      });
    }

    // Quiz results alignment
    const relevantQuiz = userProfile.quizResults.find(quiz => 
      quiz.scores.some(score => 
        score.dimension.toLowerCase().includes(item.category.toLowerCase())
      )
    );

    if (relevantQuiz) {
      const relevantScore = relevantQuiz.scores.find(score =>
        score.dimension.toLowerCase().includes(item.category.toLowerCase())
      );
      
      if (relevantScore) {
        factors.push({
          factor: 'Aptitude Match',
          weight: 0.5,
          contribution: relevantScore.score / 100,
          description: `Your ${relevantScore.dimension} aptitude score suggests good fit`
        });
      }
    }

    // Time commitment compatibility
    const timeMatch = this.checkTimeCommitmentMatch(userProfile.preferences, item.schedule);
    if (timeMatch.compatible) {
      factors.push({
        factor: 'Schedule Compatibility',
        weight: 0.4,
        contribution: timeMatch.score,
        description: timeMatch.explanation
      });
    }

    return factors;
  }

  /**
   * Check time commitment compatibility
   */
  private checkTimeCommitmentMatch(
    preferences: UserPreferences,
    schedule: any
  ): { compatible: boolean; score: number; explanation: string } {
    const userTimeCommitment = preferences.timeCommitment;
    const courseTimeCommitment = schedule.timeCommitment;

    let compatible = false;
    let score = 0;
    let explanation = '';

    if (userTimeCommitment === 'full-time' && courseTimeCommitment >= 30) {
      compatible = true;
      score = 0.9;
      explanation = 'Full-time course matches your availability';
    } else if (userTimeCommitment === 'part-time' && courseTimeCommitment <= 20) {
      compatible = true;
      score = 0.8;
      explanation = 'Part-time course fits your schedule';
    } else if (userTimeCommitment === 'flexible') {
      compatible = true;
      score = 0.7;
      explanation = 'Flexible schedule accommodates your needs';
    }

    return { compatible, score, explanation };
  }

  /**
   * Calculate novelty score
   */
  private calculateNoveltyScore(userProfile: UserProfile, item: CourseMetadata): number {
    // Check if user has explored this category before
    const categoryExploration = userProfile.interactions.filter(interaction =>
      interaction.context?.category === item.category
    ).length;

    // Check if user has similar skills
    const similarSkills = userProfile.academicHistory.flatMap(record =>
      record.subjects.map(s => s.subject.toLowerCase())
    );

    const courseSkills = item.skills.map(s => s.name.toLowerCase());
    const skillOverlap = courseSkills.filter(skill =>
      similarSkills.some(userSkill => 
        userSkill.includes(skill) || skill.includes(userSkill)
      )
    ).length;

    // Higher novelty for unexplored categories and new skills
    const categoryNovelty = Math.max(0, 1 - (categoryExploration / 5));
    const skillNovelty = Math.max(0, 1 - (skillOverlap / courseSkills.length));

    return (categoryNovelty + skillNovelty) / 2;
  }

  /**
   * Calculate confidence based on feature matches and user profile completeness
   */
  private calculateConfidence(matchingFeatures: number, userProfile: UserProfile): number {
    // Base confidence from feature matches
    const featureConfidence = Math.min(1.0, matchingFeatures / 10);
    
    // Profile completeness factor
    let completeness = 0;
    completeness += userProfile.preferences.subjects.length > 0 ? 0.2 : 0;
    completeness += userProfile.academicHistory.length > 0 ? 0.2 : 0;
    completeness += userProfile.quizResults.length > 0 ? 0.2 : 0;
    completeness += userProfile.goals.length > 0 ? 0.2 : 0;
    completeness += userProfile.interactions.length > 0 ? 0.2 : 0;

    return (featureConfidence * 0.7 + completeness * 0.3);
  }

  /**
   * Find alternative recommendations
   */
  private async findAlternatives(
    item: CourseMetadata,
    availableItems: CourseMetadata[],
    limit: number
  ): Promise<any[]> {
    const alternatives = availableItems
      .filter(altItem => altItem.id !== item.id)
      .filter(altItem => 
        altItem.category === item.category || 
        altItem.subcategory === item.subcategory ||
        altItem.skills.some(skill => 
          item.skills.some(itemSkill => itemSkill.name === skill.name)
        )
      )
      .sort((a, b) => b.ratings.overall - a.ratings.overall)
      .slice(0, limit);

    return alternatives.map(alt => ({
      itemId: alt.id,
      reason: alt.category === item.category ? 'Same category' : 'Similar skills',
      score: alt.ratings.overall / 5
    }));
  }

  /**
   * Initialize feature weights based on importance
   */
  private initializeFeatureWeights(): void {
    this.featureWeights = {
      // High importance features
      'subject_': 2.0,
      'career_': 2.0,
      'skill_': 1.8,
      'goal_': 1.8,
      
      // Medium importance features
      'academic_': 1.5,
      'grade_': 1.5,
      'learning_style_': 1.3,
      'difficulty_': 1.3,
      
      // Lower importance features
      'interaction_': 1.0,
      'demographic_': 0.8,
      'location_': 0.6,
      
      // Default weight
      'default': 1.0
    };
  }

  /**
   * Initialize category embeddings (simplified)
   */
  private initializeCategoryEmbeddings(): void {
    // In a real implementation, these would be learned embeddings
    this.categoryEmbeddings = {
      'technology': [1, 0, 0, 1, 0],
      'business': [0, 1, 0, 0, 1],
      'arts': [0, 0, 1, 0, 0],
      'science': [1, 0, 0, 0, 0],
      'engineering': [1, 0, 0, 1, 0],
      'medicine': [0, 0, 0, 0, 1]
    };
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
