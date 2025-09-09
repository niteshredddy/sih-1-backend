import { Redis } from 'ioredis';
import axios from 'axios';
import {
  UserProfile,
  CourseMetadata,
  Recommendation,
  RecommendationRequest,
  GeminiRecommendationRequest,
  GeminiRecommendationResponse,
  ConversationMessage,
  RecommendationContext
} from '../types/recommendation';

interface GeminiPromptTemplate {
  system: string;
  userContext: string;
  itemAnalysis: string;
  conversational: string;
}

interface GeminiAPIResponse {
  candidates: Array<{
    content: {
      parts: Array<{
        text: string;
      }>;
    };
    finishReason: string;
    safetyRatings: Array<{
      category: string;
      probability: string;
    }>;
  }>;
  usageMetadata: {
    promptTokenCount: number;
    candidatesTokenCount: number;
    totalTokenCount: number;
  };
}

export class GeminiRecommendationService {
  private redis: Redis;
  private geminiApiKey: string;
  private geminiApiUrl: string;
  private promptTemplates: GeminiPromptTemplate;
  private rateLimiter: Map<string, number[]> = new Map();

  constructor(redis: Redis) {
    this.redis = redis;
    this.geminiApiKey = process.env.GEMINI_API_KEY || '';
    this.geminiApiUrl = process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com/v1beta';
    this.initializePromptTemplates();
  }

  /**
   * Generate real-time recommendations using Gemini AI
   */
  async generateGeminiRecommendations(
    userProfile: UserProfile,
    availableItems: CourseMetadata[],
    request: RecommendationRequest
  ): Promise<Recommendation[]> {
    try {
      // Check rate limits
      if (!await this.checkRateLimit(userProfile.id)) {
        return this.getFallbackRecommendations(availableItems, request.limit);
      }

      // Prepare context for Gemini
      const context = await this.prepareGeminiContext(userProfile, request.context);
      
      // Get cached recommendations if available
      const cacheKey = `gemini_rec:${userProfile.id}:${this.hashContext(context)}`;
      const cached = await this.redis.get(cacheKey);
      
      if (cached && !request.context.urgency) {
        return JSON.parse(cached);
      }

      // Generate recommendations in batches to manage API costs
      const batchSize = Math.min(10, request.limit);
      const itemBatches = this.chunkArray(availableItems, batchSize);
      const allRecommendations: Recommendation[] = [];

      for (const batch of itemBatches.slice(0, 3)) { // Limit to 3 batches for cost control
        const batchRecommendations = await this.processBatchWithGemini(
          userProfile,
          batch,
          context,
          request
        );
        allRecommendations.push(...batchRecommendations);
      }

      // Sort and limit results
      const finalRecommendations = allRecommendations
        .sort((a, b) => b.score - a.score)
        .slice(0, request.limit);

      // Cache results
      await this.redis.setex(cacheKey, 1800, JSON.stringify(finalRecommendations)); // 30 min cache

      return finalRecommendations;
    } catch (error) {
      console.error('Error generating Gemini recommendations:', error);
      return this.getFallbackRecommendations(availableItems, request.limit);
    }
  }

  /**
   * Process a batch of items with Gemini AI
   */
  private async processBatchWithGemini(
    userProfile: UserProfile,
    items: CourseMetadata[],
    context: string,
    request: RecommendationRequest
  ): Promise<Recommendation[]> {
    try {
      const prompt = this.buildRecommendationPrompt(userProfile, items, context);
      
      const response = await this.callGeminiAPI(prompt);
      const recommendations = this.parseGeminiRecommendations(
        response,
        items,
        userProfile.id,
        request
      );

      return recommendations;
    } catch (error) {
      console.error('Error processing batch with Gemini:', error);
      return [];
    }
  }

  /**
   * Generate conversational career guidance
   */
  async generateConversationalGuidance(
    userProfile: UserProfile,
    message: string,
    conversationHistory: ConversationMessage[] = [],
    availableItems: CourseMetadata[] = []
  ): Promise<{
    response: string;
    recommendations: Recommendation[];
    followUpQuestions: string[];
    context: Record<string, any>;
  }> {
    try {
      // Check rate limits
      if (!await this.checkRateLimit(userProfile.id, 'conversation')) {
        return {
          response: "I'm currently experiencing high demand. Please try again in a few minutes.",
          recommendations: [],
          followUpQuestions: [],
          context: {}
        };
      }

      const prompt = this.buildConversationalPrompt(
        userProfile,
        message,
        conversationHistory,
        availableItems
      );

      const response = await this.callGeminiAPI(prompt);
      const parsedResponse = this.parseConversationalResponse(response);

      // Generate contextual recommendations if mentioned
      let recommendations: Recommendation[] = [];
      if (parsedResponse.shouldRecommend && availableItems.length > 0) {
        recommendations = await this.generateContextualRecommendations(
          userProfile,
          availableItems,
          parsedResponse.context
        );
      }

      return {
        response: parsedResponse.response,
        recommendations,
        followUpQuestions: parsedResponse.followUpQuestions,
        context: parsedResponse.context
      };
    } catch (error) {
      console.error('Error generating conversational guidance:', error);
      return {
        response: "I apologize, but I'm having trouble processing your request right now. Could you please try rephrasing your question?",
        recommendations: [],
        followUpQuestions: [
          "What subjects are you most interested in?",
          "What are your career goals?",
          "Do you prefer online or offline learning?"
        ],
        context: {}
      };
    }
  }

  /**
   * Update recommendations in real-time based on user interactions
   */
  async updateRecommendationsRealTime(
    userProfile: UserProfile,
    recentInteractions: any[],
    currentRecommendations: Recommendation[]
  ): Promise<Recommendation[]> {
    try {
      // Analyze interaction patterns
      const interactionAnalysis = await this.analyzeInteractionPatterns(recentInteractions);
      
      // Generate updated context
      const updatedContext = await this.generateUpdatedContext(
        userProfile,
        interactionAnalysis
      );

      // Get refined recommendations
      const prompt = this.buildRefinementPrompt(
        userProfile,
        currentRecommendations,
        interactionAnalysis,
        updatedContext
      );

      const response = await this.callGeminiAPI(prompt);
      const refinedRecommendations = this.parseRefinedRecommendations(
        response,
        currentRecommendations
      );

      return refinedRecommendations;
    } catch (error) {
      console.error('Error updating recommendations in real-time:', error);
      return currentRecommendations;
    }
  }

  /**
   * Call Gemini API with retry logic and error handling
   */
  private async callGeminiAPI(prompt: string): Promise<GeminiAPIResponse> {
    const maxRetries = 3;
    let lastError: Error;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const response = await axios.post(
          `${this.geminiApiUrl}/models/gemini-pro:generateContent`,
          {
            contents: [{
              parts: [{ text: prompt }]
            }],
            generationConfig: {
              temperature: 0.7,
              topK: 40,
              topP: 0.95,
              maxOutputTokens: 2048,
            },
            safetySettings: [
              {
                category: "HARM_CATEGORY_HARASSMENT",
                threshold: "BLOCK_MEDIUM_AND_ABOVE"
              },
              {
                category: "HARM_CATEGORY_HATE_SPEECH",
                threshold: "BLOCK_MEDIUM_AND_ABOVE"
              }
            ]
          },
          {
            headers: {
              'Authorization': `Bearer ${this.geminiApiKey}`,
              'Content-Type': 'application/json'
            },
            timeout: 30000
          }
        );

        // Track API usage
        await this.trackAPIUsage(response.data.usageMetadata);

        return response.data;
      } catch (error) {
        lastError = error as Error;
        
        if (attempt < maxRetries) {
          // Exponential backoff
          await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 1000));
        }
      }
    }

    throw lastError!;
  }

  /**
   * Build recommendation prompt for Gemini
   */
  private buildRecommendationPrompt(
    userProfile: UserProfile,
    items: CourseMetadata[],
    context: string
  ): string {
    return `${this.promptTemplates.system}

${context}

User Profile Summary:
- Interests: ${userProfile.preferences.subjects.join(', ')}
- Career Goals: ${userProfile.preferences.careerFields.join(', ')}
- Learning Style: ${userProfile.preferences.learningStyle}
- Budget: ${userProfile.preferences.budgetRange.min}-${userProfile.preferences.budgetRange.max} ${userProfile.preferences.budgetRange.currency}
- Academic Background: ${userProfile.academicHistory.map(h => `${h.level} in ${h.field} (GPA: ${h.gpa}/${h.maxGpa})`).join(', ')}
- Quiz Results: ${userProfile.quizResults.map(q => `${q.quizType}: ${q.scores.map(s => `${s.dimension}=${s.score}`).join(', ')}`).join('; ')}

Available Courses:
${items.map((item, index) => `
${index + 1}. ${item.title}
   Category: ${item.category} | Level: ${item.level} | Duration: ${item.duration}h
   Price: ${item.pricing.amount} ${item.pricing.currency} | Rating: ${item.ratings.overall}/5
   Skills: ${item.skills.map(s => s.name).join(', ')}
   Description: ${item.description.substring(0, 200)}...
`).join('')}

For each course, provide:
1. Relevance score (0.0-1.0)
2. Confidence level (0.0-1.0)
3. Key matching factors
4. Personalized explanation
5. Potential concerns

Format as JSON:
{
  "recommendations": [
    {
      "courseId": "string",
      "score": number,
      "confidence": number,
      "matchingFactors": ["factor1", "factor2"],
      "explanation": "string",
      "concerns": ["concern1", "concern2"]
    }
  ]
}`;
  }

  /**
   * Build conversational prompt for career guidance
   */
  private buildConversationalPrompt(
    userProfile: UserProfile,
    message: string,
    history: ConversationMessage[],
    availableItems: CourseMetadata[]
  ): string {
    const conversationContext = history.slice(-5).map(msg => 
      `${msg.role}: ${msg.content}`
    ).join('\n');

    return `${this.promptTemplates.conversational}

User Profile:
- Name: ${userProfile.id}
- Interests: ${userProfile.preferences.subjects.join(', ')}
- Career Goals: ${userProfile.goals.map(g => `${g.field} - ${g.role}`).join(', ')}
- Academic Level: ${userProfile.academicHistory.map(h => h.level).join(', ')}

Recent Conversation:
${conversationContext}

Current Message: ${message}

Available Courses: ${availableItems.length} courses available

Respond as a knowledgeable career counselor. Provide:
1. A helpful, personalized response
2. Whether to recommend courses (true/false)
3. 2-3 follow-up questions
4. Context for future interactions

Format as JSON:
{
  "response": "string",
  "shouldRecommend": boolean,
  "followUpQuestions": ["question1", "question2", "question3"],
  "context": {
    "userIntent": "string",
    "topicFocus": "string",
    "nextSteps": "string"
  }
}`;
  }

  /**
   * Parse Gemini recommendations response
   */
  private parseGeminiRecommendations(
    response: GeminiAPIResponse,
    items: CourseMetadata[],
    userId: string,
    request: RecommendationRequest
  ): Recommendation[] {
    try {
      const text = response.candidates[0].content.parts[0].text;
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      
      if (!jsonMatch) {
        throw new Error('No JSON found in response');
      }

      const parsed = JSON.parse(jsonMatch[0]);
      const recommendations: Recommendation[] = [];

      for (const rec of parsed.recommendations || []) {
        const item = items.find(i => i.id === rec.courseId);
        if (!item || rec.score < 0.3) continue;

        recommendations.push({
          id: `gemini_${userId}_${item.id}_${Date.now()}`,
          itemId: item.id,
          itemType: 'course',
          score: rec.score,
          confidence: rec.confidence,
          reasoning: {
            primaryFactors: rec.matchingFactors.map((factor: string) => ({
              factor,
              weight: 1.0,
              contribution: rec.score,
              description: factor
            })),
            secondaryFactors: [],
            userMatchScore: rec.score,
            contentMatchScore: rec.score,
            popularityScore: item.ratings.overall / 5,
            noveltyScore: 0.5,
            explanation: rec.explanation,
            geminiInsights: rec.explanation
          },
          metadata: item,
          personalizedFeatures: [
            {
              feature: 'AI Analysis',
              value: 'Gemini AI Recommendation',
              relevanceScore: rec.confidence,
              explanation: rec.explanation
            }
          ],
          alternatives: [],
          timestamp: new Date(),
          algorithmUsed: 'gemini_ai',
          abTestGroup: request.context.sessionId ? 
            await this.getABTestGroup(request.context.sessionId) : undefined
        });
      }

      return recommendations;
    } catch (error) {
      console.error('Error parsing Gemini recommendations:', error);
      return [];
    }
  }

  /**
   * Parse conversational response from Gemini
   */
  private parseConversationalResponse(response: GeminiAPIResponse): any {
    try {
      const text = response.candidates[0].content.parts[0].text;
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }

      // Fallback if no JSON structure
      return {
        response: text,
        shouldRecommend: text.toLowerCase().includes('recommend'),
        followUpQuestions: [
          "What specific area interests you most?",
          "What's your timeline for starting?",
          "Do you have any budget constraints?"
        ],
        context: {
          userIntent: 'general_inquiry',
          topicFocus: 'career_guidance',
          nextSteps: 'provide_more_info'
        }
      };
    } catch (error) {
      console.error('Error parsing conversational response:', error);
      return {
        response: "I understand you're looking for guidance. Could you tell me more about your specific interests?",
        shouldRecommend: false,
        followUpQuestions: [
          "What subjects do you enjoy most?",
          "What career path are you considering?",
          "What's your current education level?"
        ],
        context: {}
      };
    }
  }

  /**
   * Check rate limits for API usage
   */
  private async checkRateLimit(userId: string, type: 'recommendation' | 'conversation' = 'recommendation'): Promise<boolean> {
    const key = `${userId}_${type}`;
    const now = Date.now();
    const windowMs = 60000; // 1 minute window
    const limits = {
      recommendation: 10, // 10 recommendation requests per minute
      conversation: 20    // 20 conversation requests per minute
    };

    if (!this.rateLimiter.has(key)) {
      this.rateLimiter.set(key, []);
    }

    const requests = this.rateLimiter.get(key)!;
    
    // Remove old requests outside the window
    const validRequests = requests.filter(timestamp => now - timestamp < windowMs);
    
    if (validRequests.length >= limits[type]) {
      return false;
    }

    validRequests.push(now);
    this.rateLimiter.set(key, validRequests);
    
    return true;
  }

  /**
   * Track API usage for cost monitoring
   */
  private async trackAPIUsage(usageMetadata: any): Promise<void> {
    try {
      const usage = {
        timestamp: new Date(),
        promptTokens: usageMetadata.promptTokenCount,
        completionTokens: usageMetadata.candidatesTokenCount,
        totalTokens: usageMetadata.totalTokenCount,
        estimatedCost: this.calculateCost(usageMetadata.totalTokenCount)
      };

      await this.redis.lpush('gemini_usage', JSON.stringify(usage));
      await this.redis.ltrim('gemini_usage', 0, 999); // Keep last 1000 entries
    } catch (error) {
      console.error('Error tracking API usage:', error);
    }
  }

  /**
   * Calculate estimated cost based on token usage
   */
  private calculateCost(totalTokens: number): number {
    // Gemini Pro pricing (approximate)
    const costPerToken = 0.00025 / 1000; // $0.00025 per 1K tokens
    return totalTokens * costPerToken;
  }

  /**
   * Initialize prompt templates
   */
  private initializePromptTemplates(): void {
    this.promptTemplates = {
      system: `You are an expert AI career counselor specializing in personalized course recommendations for Indian students. You have deep knowledge of:
- Indian education system and career paths
- Global job market trends
- Skill requirements for different industries
- Learning preferences and styles
- Budget considerations for Indian families

Your goal is to provide highly personalized, actionable recommendations that consider the user's complete profile, preferences, and constraints.`,

      userContext: `Analyze the user's complete profile including academic history, quiz results, preferences, and goals to understand their learning style, career aspirations, and constraints.`,

      itemAnalysis: `Evaluate each course based on:
- Relevance to user's interests and goals
- Appropriateness for their skill level
- Budget compatibility
- Learning style match
- Career advancement potential
- Market demand for skills taught`,

      conversational: `You are a friendly, knowledgeable career counselor having a conversation with a student. Provide helpful, encouraging guidance while being conversational and supportive. Ask thoughtful follow-up questions to better understand their needs.`
    };
  }

  /**
   * Utility functions
   */
  private chunkArray<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += size) {
      chunks.push(array.slice(i, i + size));
    }
    return chunks;
  }

  private hashContext(context: string): string {
    // Simple hash function for caching
    let hash = 0;
    for (let i = 0; i < context.length; i++) {
      const char = context.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash).toString();
  }

  private async prepareGeminiContext(userProfile: UserProfile, context: RecommendationContext): Promise<string> {
    return `Context: User is ${context.userIntent} on ${context.currentPage} with ${context.urgency} urgency at ${context.timeOfDay}.`;
  }

  private getFallbackRecommendations(items: CourseMetadata[], limit: number): Recommendation[] {
    return items
      .sort((a, b) => b.ratings.overall - a.ratings.overall)
      .slice(0, limit)
      .map(item => ({
        id: `fallback_${item.id}_${Date.now()}`,
        itemId: item.id,
        itemType: 'course' as const,
        score: item.ratings.overall / 5,
        confidence: 0.5,
        reasoning: {
          primaryFactors: [{
            factor: 'High Rating',
            weight: 1.0,
            contribution: item.ratings.overall / 5,
            description: 'Popular course with high ratings'
          }],
          secondaryFactors: [],
          userMatchScore: 0.5,
          contentMatchScore: 0.5,
          popularityScore: item.ratings.overall / 5,
          noveltyScore: 0.5,
          explanation: 'Recommended based on popularity and ratings',
          geminiInsights: undefined
        },
        metadata: item,
        personalizedFeatures: [],
        alternatives: [],
        timestamp: new Date(),
        algorithmUsed: 'gemini_ai'
      }));
  }

  private async getABTestGroup(sessionId: string): Promise<string | undefined> {
    try {
      return await this.redis.get(`ab_test:${sessionId}`) || undefined;
    } catch {
      return undefined;
    }
  }

  // Placeholder methods for additional functionality
  private async analyzeInteractionPatterns(interactions: any[]): Promise<any> {
    return { patterns: 'analyzed' };
  }

  private async generateUpdatedContext(userProfile: UserProfile, analysis: any): Promise<string> {
    return 'Updated context based on recent interactions';
  }

  private buildRefinementPrompt(userProfile: UserProfile, recommendations: Recommendation[], analysis: any, context: string): string {
    return `Refine recommendations based on user interactions: ${context}`;
  }

  private parseRefinedRecommendations(response: GeminiAPIResponse, current: Recommendation[]): Recommendation[] {
    return current; // Placeholder
  }

  private async generateContextualRecommendations(userProfile: UserProfile, items: CourseMetadata[], context: any): Promise<Recommendation[]> {
    return []; // Placeholder
  }
}
