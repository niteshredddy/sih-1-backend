import { Redis } from 'ioredis';
import axios from 'axios';
import { v4 as uuidv4 } from 'uuid';
import {
  AICounselorConfig,
  ConversationSession,
  ConversationContext,
  AICounselorResponse,
  IntentType,
  Language,
  LanguageConfig,
  MultilingualPrompt,
  ConversationMemory,
  ConversationMessage,
  UserProfile,
  EmotionalState,
  EscalationLevel,
  PerformanceMetrics,
  AICounselorStats,
  SafetyIncident,
  EscalationTrigger
} from '../types/aiCounselor';
import { CollegeDataService } from './collegeDataService';
import { PerformanceAnalyticsService } from './performanceAnalyticsService';
import { RateLimitService } from './rateLimitService';

export class AICareerCounselorService {
  private redis: Redis;
  private geminiApiKey: string;
  private geminiApiUrl: string;
  private config: AICounselorConfig;
  private languageConfigs: Map<Language, LanguageConfig>;
  private promptTemplates: Map<Language, MultilingualPrompt>;
  private collegeService: CollegeDataService;
  private analyticsService: PerformanceAnalyticsService;
  private rateLimitService: RateLimitService;
  private activeSessions: Map<string, ConversationSession> = new Map();
  private performanceMetrics: PerformanceMetrics;

  constructor(
    redis: Redis,
    collegeService: CollegeDataService,
    analyticsService: PerformanceAnalyticsService,
    rateLimitService: RateLimitService
  ) {
    this.redis = redis;
    this.geminiApiKey = process.env.GEMINI_API_KEY || '';
    this.geminiApiUrl = process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com/v1beta';
    this.collegeService = collegeService;
    this.analyticsService = analyticsService;
    this.rateLimitService = rateLimitService;
    
    this.initializeConfig();
    this.initializeLanguageConfigs();
    this.initializePromptTemplates();
    this.initializePerformanceMetrics();
  }

  /**
   * Start a new conversation session
   */
  async startSession(
    userId: string,
    language: Language = 'en',
    userProfile?: Partial<UserProfile>
  ): Promise<ConversationSession> {
    try {
      // Check rate limits
      if (!await this.rateLimitService.checkLimit(`session_start:${userId}`, 5, 60000)) {
        throw new Error('Rate limit exceeded for session creation');
      }

      const sessionId = uuidv4();
      const session: ConversationSession = {
        id: sessionId,
        userId,
        language,
        startTime: new Date(),
        lastActivity: new Date(),
        messageCount: 0,
        totalTokens: 0,
        estimatedCost: 0,
        escalationLevel: 'ai_only',
        context: await this.initializeConversationContext(userId, language, userProfile),
        analytics: this.initializeSessionAnalytics(),
        isActive: true
      };

      // Store session in Redis with TTL
      await this.redis.setex(
        `session:${sessionId}`,
        3600, // 1 hour TTL
        JSON.stringify(session)
      );

      // Store in memory for quick access
      this.activeSessions.set(sessionId, session);

      // Track session start
      await this.trackSessionStart(session);

      return session;
    } catch (error) {
      console.error('Error starting session:', error);
      throw error;
    }
  }

  /**
   * Process user message and generate AI response
   */
  async processMessage(
    sessionId: string,
    userMessage: string,
    language?: Language
  ): Promise<AICounselorResponse> {
    const startTime = Date.now();
    
    try {
      // Retrieve session
      const session = await this.getSession(sessionId);
      if (!session) {
        throw new Error('Session not found');
      }

      // Update language if provided
      if (language && language !== session.language) {
        session.language = language;
        await this.updateSession(session);
      }

      // Check rate limits
      if (!await this.rateLimitService.checkLimit(`message:${session.userId}`, 20, 60000)) {
        throw new Error('Rate limit exceeded for messages');
      }

      // Detect intent and entities
      const intentAnalysis = await this.detectIntent(userMessage, session.language);
      
      // Check for escalation triggers
      const escalationCheck = await this.checkEscalationTriggers(session, userMessage, intentAnalysis);
      
      // Generate AI response
      const aiResponse = await this.generateAIResponse(session, userMessage, intentAnalysis);
      
      // Apply safety filters
      const safetyCheck = await this.applySafetyFilters(aiResponse.response, session.language);
      
      // Create response object
      const response: AICounselorResponse = {
        id: uuidv4(),
        sessionId,
        timestamp: new Date(),
        response: safetyCheck.safe ? aiResponse.response : safetyCheck.alternativeResponse,
        language: session.language,
        intent: intentAnalysis.intent,
        confidence: intentAnalysis.confidence,
        followUpQuestions: aiResponse.followUpQuestions,
        recommendations: aiResponse.recommendations,
        emotionalSupport: aiResponse.emotionalSupport,
        nextSteps: aiResponse.nextSteps,
        escalationNeeded: escalationCheck.escalationNeeded,
        cost: {
          tokens: aiResponse.tokens,
          estimatedCost: aiResponse.estimatedCost
        },
        safety: {
          flagged: !safetyCheck.safe,
          reason: safetyCheck.reason,
          action: safetyCheck.action
        }
      };

      // Update session
      await this.updateSessionWithMessage(session, userMessage, response);
      
      // Track performance
      const responseTime = Date.now() - startTime;
      await this.trackPerformanceMetrics(responseTime, response);

      // Check if escalation is needed
      if (escalationCheck.escalationNeeded) {
        await this.handleEscalation(session, escalationCheck);
      }

      return response;
    } catch (error) {
      console.error('Error processing message:', error);
      throw error;
    }
  }

  // Additional methods will be implemented in subsequent edits...

  /**
   * Get conversation history
   */
  async getConversationHistory(
    sessionId: string,
    limit: number = 50
  ): Promise<ConversationMessage[]> {
    try {
      const session = await this.getSession(sessionId);
      if (!session) {
        throw new Error('Session not found');
      }

      const messages = await this.redis.lrange(`messages:${sessionId}`, 0, limit - 1);
      return messages.map(msg => JSON.parse(msg)).reverse();
    } catch (error) {
      console.error('Error getting conversation history:', error);
      return [];
    }
  }

  /**
   * Get session analytics
   */
  async getSessionAnalytics(sessionId: string): Promise<any> {
    try {
      const session = await this.getSession(sessionId);
      if (!session) {
        throw new Error('Session not found');
      }

      return {
        sessionId,
        analytics: session.analytics,
        performance: await this.calculateSessionPerformance(sessionId),
        recommendations: await this.getSessionRecommendations(sessionId)
      };
    } catch (error) {
      console.error('Error getting session analytics:', error);
      return null;
    }
  }

  /**
   * Get overall counselor statistics
   */
  async getCounselorStats(): Promise<AICounselorStats> {
    try {
      const stats = await this.redis.get('counselor_stats');
      if (stats) {
        return JSON.parse(stats);
      }

      // Calculate stats if not cached
      const calculatedStats = await this.calculateOverallStats();
      
      // Cache for 5 minutes
      await this.redis.setex('counselor_stats', 300, JSON.stringify(calculatedStats));
      
      return calculatedStats;
    } catch (error) {
      console.error('Error getting counselor stats:', error);
      return this.getDefaultStats();
    }
  }

  /**
   * End conversation session
   */
  async endSession(sessionId: string): Promise<void> {
    try {
      const session = await this.getSession(sessionId);
      if (!session) {
        return;
      }

      session.isActive = false;
      session.analytics.engagementMetrics.sessionDuration = 
        Date.now() - session.startTime.getTime();

      // Update final analytics
      await this.updateSession(session);
      
      // Remove from active sessions
      this.activeSessions.delete(sessionId);
      
      // Track session end
      await this.trackSessionEnd(session);
      
      // Clean up Redis keys
      await this.redis.del(`session:${sessionId}`);
      await this.redis.del(`messages:${sessionId}`);
    } catch (error) {
      console.error('Error ending session:', error);
    }
  }

  /**
   * Initialize conversation context
   */
  private async initializeConversationContext(
    userId: string,
    language: Language,
    userProfile?: Partial<UserProfile>
  ): Promise<ConversationContext> {
    // Get user profile from database or create default
    const profile = userProfile || await this.getUserProfile(userId) || this.getDefaultUserProfile(userId);
    
    return {
      userProfile: profile,
      currentTopic: 'greeting',
      conversationFlow: {
        currentPhase: 'greeting',
        nextPhase: 'assessment',
        phaseHistory: [],
        branchingPoints: []
      },
      emotionalState: {
        primary: 'hopeful',
        intensity: 5,
        secondary: [],
        triggers: [],
        supportNeeded: false
      },
      culturalContext: await this.getCulturalContext(profile.culturalBackground, language),
      intentHistory: [],
      preferences: await this.getUserPreferences(userId),
      constraints: await this.getUserConstraints(userId)
    };
  }

  /**
   * Detect intent and extract entities from user message
   */
  private async detectIntent(
    message: string,
    language: Language
  ): Promise<{
    intent: IntentType;
    confidence: number;
    entities: any[];
    context: string;
  }> {
    try {
      const prompt = this.buildIntentDetectionPrompt(message, language);
      const response = await this.callGeminiAPI(prompt, 1000);
      
      // Parse intent detection response
      const intentData = this.parseIntentResponse(response);
      
      return {
        intent: intentData.intent,
        confidence: intentData.confidence,
        entities: intentData.entities || [],
        context: intentData.context || ''
      };
    } catch (error) {
      console.error('Error detecting intent:', error);
      return {
        intent: 'general_inquiry',
        confidence: 0.5,
        entities: [],
        context: 'fallback'
      };
    }
  }

  /**
   * Generate AI response using Gemini
   */
  private async generateAIResponse(
    session: ConversationSession,
    userMessage: string,
    intentAnalysis: any
  ): Promise<{
    response: string;
    followUpQuestions: string[];
    recommendations: any[];
    emotionalSupport: any;
    nextSteps: string[];
    tokens: number;
    estimatedCost: number;
  }> {
    try {
      const prompt = this.buildResponsePrompt(session, userMessage, intentAnalysis);
      const response = await this.callGeminiAPI(prompt, this.config.maxTokens);
      
      // Parse AI response
      const parsedResponse = this.parseAIResponse(response);
      
      // Calculate cost
      const cost = this.calculateCost(response.usageMetadata?.totalTokenCount || 0);
      
      return {
        response: parsedResponse.response,
        followUpQuestions: parsedResponse.followUpQuestions || [],
        recommendations: parsedResponse.recommendations || [],
        emotionalSupport: parsedResponse.emotionalSupport || {},
        nextSteps: parsedResponse.nextSteps || [],
        tokens: response.usageMetadata?.totalTokenCount || 0,
        estimatedCost: cost
      };
    } catch (error) {
      console.error('Error generating AI response:', error);
      return this.getFallbackResponse(session.language);
    }
  }

  /**
   * Apply safety filters to AI response
   */
  private async applySafetyFilters(
    response: string,
    language: Language
  ): Promise<{
    safe: boolean;
    reason?: string;
    alternativeResponse: string;
    action?: string;
  }> {
    try {
      const safetyPrompt = this.buildSafetyCheckPrompt(response, language);
      const safetyResponse = await this.callGeminiAPI(safetyPrompt, 500);
      
      const safetyCheck = this.parseSafetyResponse(safetyResponse);
      
      if (!safetyCheck.safe) {
        return {
          safe: false,
          reason: safetyCheck.reason,
          alternativeResponse: this.getSafeAlternativeResponse(language),
          action: 'flagged_for_review'
        };
      }
      
      return {
        safe: true,
        alternativeResponse: response,
        action: 'approved'
      };
    } catch (error) {
      console.error('Error applying safety filters:', error);
      return {
        safe: true,
        alternativeResponse: response,
        action: 'error_fallback'
      };
    }
  }

  /**
   * Check for escalation triggers
   */
  private async checkEscalationTriggers(
    session: ConversationSession,
    userMessage: string,
    intentAnalysis: any
  ): Promise<{
    escalationNeeded: boolean;
    level: EscalationLevel;
    reason: string;
    triggers: string[];
  }> {
    const triggers: string[] = [];
    let escalationLevel: EscalationLevel = 'ai_only';
    let escalationNeeded = false;

    // Check emotional state
    if (session.context.emotionalState.intensity > 8) {
      triggers.push('high_emotional_intensity');
      escalationLevel = 'ai_with_human_support';
      escalationNeeded = true;
    }

    // Check for safety concerns
    if (intentAnalysis.intent === 'escalation_request') {
      triggers.push('explicit_escalation_request');
      escalationLevel = 'human_escalation';
      escalationNeeded = true;
    }

    // Check session length
    if (session.messageCount > this.config.maxConversationLength) {
      triggers.push('session_length_exceeded');
      escalationLevel = 'ai_with_human_support';
      escalationNeeded = true;
    }

    // Check cost limits
    if (session.estimatedCost > this.config.costLimitPerSession) {
      triggers.push('cost_limit_exceeded');
      escalationLevel = 'ai_with_human_support';
      escalationNeeded = true;
    }

    return {
      escalationNeeded,
      level: escalationLevel,
      reason: triggers.join(', '),
      triggers
    };
  }

  /**
   * Call Gemini API with retry logic
   */
  private async callGeminiAPI(
    prompt: string,
    maxTokens: number
  ): Promise<any> {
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
              temperature: this.config.temperature,
              topK: this.config.topK,
              topP: this.config.topP,
              maxOutputTokens: maxTokens,
            },
            safetySettings: this.config.safetySettings
          },
          {
            headers: {
              'Authorization': `Bearer ${this.geminiApiKey}`,
              'Content-Type': 'application/json'
            },
            timeout: this.config.responseTimeLimit
          }
        );

        return response.data;
      } catch (error) {
        lastError = error as Error;
        
        if (attempt < maxRetries) {
          await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 1000));
        }
      }
    }

    throw lastError!;
  }

  /**
   * Initialize configuration
   */
  private initializeConfig(): void {
    this.config = {
      model: 'gemini-pro',
      maxTokens: 2048,
      temperature: 0.7,
      topK: 40,
      topP: 0.95,
      safetySettings: [
        {
          category: 'HARM_CATEGORY_HARASSMENT',
          threshold: 'BLOCK_MEDIUM_AND_ABOVE'
        },
        {
          category: 'HARM_CATEGORY_HATE_SPEECH',
          threshold: 'BLOCK_MEDIUM_AND_ABOVE'
        },
        {
          category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT',
          threshold: 'BLOCK_MEDIUM_AND_ABOVE'
        },
        {
          category: 'HARM_CATEGORY_DANGEROUS_CONTENT',
          threshold: 'BLOCK_MEDIUM_AND_ABOVE'
        }
      ],
      responseTimeLimit: 2000, // 2 seconds
      maxConversationLength: 100,
      supportedLanguages: ['en', 'hi', 'ur', 'doi'],
      escalationThreshold: 0.8,
      costLimitPerSession: 0.50 // $0.50 per session
    };
  }

  /**
   * Initialize language configurations
   */
  private initializeLanguageConfigs(): void {
    this.languageConfigs = new Map([
      ['en', {
        code: 'en',
        name: 'English',
        nativeName: 'English',
        culturalContext: ['Western', 'Global'],
        greetingPatterns: ['Hello', 'Hi', 'Good morning', 'Good afternoon'],
        formalityLevels: 'mixed'
      }],
      ['hi', {
        code: 'hi',
        name: 'Hindi',
        nativeName: 'हिंदी',
        culturalContext: ['Indian', 'South Asian'],
        greetingPatterns: ['नमस्ते', 'नमस्कार', 'सुप्रभात', 'शुभ दिन'],
        formalityLevels: 'formal'
      }],
      ['ur', {
        code: 'ur',
        name: 'Urdu',
        nativeName: 'اردو',
        culturalContext: ['Indian', 'Pakistani', 'South Asian'],
        greetingPatterns: ['السلام علیکم', 'آداب', 'خوش آمدید'],
        formalityLevels: 'formal'
      }],
      ['doi', {
        code: 'doi',
        name: 'Dogri',
        nativeName: 'डोगरी',
        culturalContext: ['Indian', 'Jammu & Kashmir', 'Himalayan'],
        greetingPatterns: ['जय देव', 'नमस्कार', 'सत श्री अकाल'],
        formalityLevels: 'formal'
      }]
    ]);
  }

  /**
   * Initialize prompt templates for each language
   */
  private initializePromptTemplates(): void {
    this.promptTemplates = new Map();
    
    // English prompts
    this.promptTemplates.set('en', {
      language: 'en',
      systemPrompt: `You are an expert AI career counselor specializing in Indian education and career guidance. Provide supportive, culturally appropriate advice in English.`,
      culturalContext: 'Focus on Indian education system, career opportunities, and cultural values.',
      greetingTemplates: [
        'Hello! I\'m here to help you with your career journey. How can I assist you today?',
        'Welcome! I\'m excited to help you explore your career options. What would you like to discuss?'
      ],
      responseTemplates: {
        career_guidance: 'Based on your interests and background, I can help you explore {career_path}.',
        course_recommendation: 'I\'d recommend looking into {course_type} courses that align with your goals.',
        emotional_support: 'I understand this can be overwhelming. Let\'s take it step by step.'
      },
      escalationTemplates: [
        'I think it would be helpful to connect you with a human counselor for more personalized guidance.',
        'For this specific concern, I recommend speaking with one of our experienced counselors.'
      ],
      safetyFilters: [
        'Avoid harmful advice',
        'Maintain professional boundaries',
        'Respect cultural sensitivities'
      ]
    });

    // Hindi prompts
    this.promptTemplates.set('hi', {
      language: 'hi',
      systemPrompt: `आप एक विशेषज्ञ AI करियर काउंसलर हैं जो भारतीय शिक्षा और करियर मार्गदर्शन में विशेषज्ञता रखते हैं। हिंदी में सहायक, सांस्कृतिक रूप से उपयुक्त सलाह दें।`,
      culturalContext: 'भारतीय शिक्षा प्रणाली, करियर के अवसरों और सांस्कृतिक मूल्यों पर ध्यान केंद्रित करें।',
      greetingTemplates: [
        'नमस्ते! मैं आपकी करियर यात्रा में मदद करने के लिए यहाँ हूँ। आज मैं आपकी कैसे सहायता कर सकता हूँ?',
        'स्वागत है! मैं आपके करियर विकल्पों की खोज में मदद करने के लिए उत्साहित हूँ। आप क्या चर्चा करना चाहेंगे?'
      ],
      responseTemplates: {
        career_guidance: 'आपकी रुचियों और पृष्ठभूमि के आधार पर, मैं आपको {career_path} की खोज में मदद कर सकता हूँ।',
        course_recommendation: 'मैं आपके लक्ष्यों के अनुरूप {course_type} पाठ्यक्रमों को देखने की सलाह दूंगा।',
        emotional_support: 'मैं समझता हूँ कि यह भारी लग सकता है। चलिए इसे कदम-कदम करते हैं।'
      },
      escalationTemplates: [
        'मुझे लगता है कि अधिक व्यक्तिगत मार्गदर्शन के लिए आपको मानव काउंसलर से जोड़ना सहायक होगा।',
        'इस विशिष्ट चिंता के लिए, मैं हमारे अनुभवी काउंसलरों में से एक से बात करने की सिफारिश करता हूँ।'
      ],
      safetyFilters: [
        'हानिकारक सलाह से बचें',
        'पेशेवर सीमाओं को बनाए रखें',
        'सांस्कृतिक संवेदनशीलताओं का सम्मान करें'
      ]
    });

    // Urdu prompts
    this.promptTemplates.set('ur', {
      language: 'ur',
      systemPrompt: `آپ ایک ماہر AI کیریئر کاؤنسلر ہیں جو بھارتی تعلیم اور کیریئر گائیڈنس میں مہارت رکھتے ہیں۔ اردو میں مددگار، ثقافتی طور پر مناسب مشورہ دیں۔`,
      culturalContext: 'بھارتی تعلیمی نظام، کیریئر کے مواقع اور ثقافتی اقدار پر توجہ مرکوز کریں۔',
      greetingTemplates: [
        'السلام علیکم! میں آپ کی کیریئر کی سفر میں مدد کرنے کے لیے یہاں ہوں۔ آج میں آپ کی کیسے مدد کر سکتا ہوں؟',
        'خوش آمدید! میں آپ کے کیریئر کے اختیارات کی تلاش میں مدد کرنے کے لیے پرجوش ہوں۔ آپ کیا بات کرنا چاہیں گے؟'
      ],
      responseTemplates: {
        career_guidance: 'آپ کی دلچسپیوں اور پس منظر کی بنیاد پر، میں آپ کو {career_path} کی تلاش میں مدد کر سکتا ہوں۔',
        course_recommendation: 'میں آپ کے اہداف کے مطابق {course_type} کورسز کو دیکھنے کی تجویز دوں گا۔',
        emotional_support: 'میں سمجھتا ہوں کہ یہ بھاری لگ سکتا ہے۔ آئیے اسے قدم بہ قدم کرتے ہیں۔'
      },
      escalationTemplates: [
        'مجھے لگتا ہے کہ زیادہ ذاتی رہنمائی کے لیے آپ کو انسانی کاؤنسلر سے جوڑنا مددگار ہوگا۔',
        'اس خاص تشویش کے لیے، میں ہمارے تجربہ کار کاؤنسلروں میں سے ایک سے بات کرنے کی تجویز دیتا ہوں۔'
      ],
      safetyFilters: [
        'نقصان دہ مشورے سے بچیں',
        'پیشہ ورانہ حدود کو برقرار رکھیں',
        'ثقافتی حساسیتوں کا احترام کریں'
      ]
    });

    // Dogri prompts
    this.promptTemplates.set('doi', {
      language: 'doi',
      systemPrompt: `तुस एक विशेषज्ञ AI करियर काउंसलर हो जो भारतीय शिक्षा और करियर मार्गदर्शन में विशेषज्ञता रखदे हो। डोगरी में सहायक, सांस्कृतिक रूप से उपयुक्त सलाह देवो।`,
      culturalContext: 'भारतीय शिक्षा प्रणाली, करियर के अवसरों और सांस्कृतिक मूल्यों पर ध्यान केंद्रित करो।',
      greetingTemplates: [
        'जय देव! मैं तुहाडी करियर यात्रा में मदद करने ले लिए इथे हां। आज मैं तुहाडी कैसे सहायता कर सकदा हां?',
        'स्वागत है! मैं तुहाडे करियर विकल्पों की खोज में मदद करने ले लिए उत्साहित हां। तुस क्या चर्चा करना चाहो गे?'
      ],
      responseTemplates: {
        career_guidance: 'तुहाडी रुचियों और पृष्ठभूमि के आधार पर, मैं तुस नूं {career_path} की खोज में मदद कर सकदा हां।',
        course_recommendation: 'मैं तुहाडे लक्ष्यों के अनुरूप {course_type} पाठ्यक्रमों को देखने की सलाह दूंगा।',
        emotional_support: 'मैं समझदा हां कि यह भारी लग सकदा है। चलिए इसे कदम-कदम करदे हैं।'
      },
      escalationTemplates: [
        'मुझे लगदा है कि अधिक व्यक्तिगत मार्गदर्शन ले लिए तुस नूं मानव काउंसलर नाल जोड़ना सहायक होगा।',
        'इस विशिष्ट चिंता ले लिए, मैं सादे अनुभवी काउंसलरों में से एक नाल बात करने की सिफारिश करदा हां।'
      ],
      safetyFilters: [
        'हानिकारक सलाह तो बचो',
        'पेशेवर सीमाओं नूं बनाए रखो',
        'सांस्कृतिक संवेदनशीलताओं नूं सम्मान करो'
      ]
    });
  }

  /**
   * Initialize performance metrics
   */
  private initializePerformanceMetrics(): void {
    this.performanceMetrics = {
      responseTime: { average: 0, p95: 0, p99: 0, min: 0, max: 0 },
      accuracy: { intentRecognition: 0, entityExtraction: 0, responseRelevance: 0, culturalAppropriateness: 0 },
      cost: { totalSpent: 0, costPerSession: 0, costPerMessage: 0, budgetUtilization: 0 },
      safety: { incidentsCount: 0, escalationRate: 0, falsePositiveRate: 0, responseTime: 0 }
    };
  }

  // Helper methods
  private async getSession(sessionId: string): Promise<ConversationSession | null> {
    try {
      const sessionData = await this.redis.get(`session:${sessionId}`);
      return sessionData ? JSON.parse(sessionData) : null;
    } catch (error) {
      return null;
    }
  }

  private async updateSession(session: ConversationSession): Promise<void> {
    await this.redis.setex(`session:${session.id}`, 3600, JSON.stringify(session));
  }

  private async updateSessionWithMessage(
    session: ConversationSession,
    userMessage: string,
    aiResponse: AICounselorResponse
  ): Promise<void> {
    // Update session analytics
    session.messageCount++;
    session.totalTokens += aiResponse.cost.tokens;
    session.estimatedCost += aiResponse.cost.estimatedCost;
    session.lastActivity = new Date();

    // Store messages
    const userMsg: ConversationMessage = {
      id: uuidv4(),
      timestamp: new Date(),
      sender: 'user',
      content: userMessage,
      language: session.language,
      intent: aiResponse.intent
    };

    const aiMsg: ConversationMessage = {
      id: aiResponse.id,
      timestamp: aiResponse.timestamp,
      sender: 'ai',
      content: aiResponse.response,
      language: aiResponse.language,
      intent: aiResponse.intent
    };

    await this.redis.lpush(`messages:${session.id}`, JSON.stringify(userMsg));
    await this.redis.lpush(`messages:${session.id}`, JSON.stringify(aiMsg));
    await this.redis.ltrim(`messages:${session.id}`, 0, 999); // Keep last 1000 messages

    // Update session
    await this.updateSession(session);
  }

  private buildIntentDetectionPrompt(message: string, language: Language): string {
    const template = this.promptTemplates.get(language);
    return `${template?.systemPrompt || ''}

Analyze the following message and detect the user's intent:

Message: "${message}"

Provide response in JSON format:
{
  "intent": "intent_type",
  "confidence": 0.0-1.0,
  "entities": [],
  "context": "string"
}`;
  }

  private buildResponsePrompt(session: ConversationSession, userMessage: string, intentAnalysis: any): string {
    const template = this.promptTemplates.get(session.language);
    const context = session.context;
    
    return `${template?.systemPrompt || ''}

User Profile: ${context.userProfile.name}, ${context.userProfile.age} years old
Current Topic: ${context.currentTopic}
Emotional State: ${context.emotionalState.primary} (intensity: ${context.emotionalState.intensity})

User Message: "${userMessage}"
Detected Intent: ${intentAnalysis.intent} (confidence: ${intentAnalysis.confidence})

Provide a helpful, culturally appropriate response in ${session.language === 'en' ? 'English' : 'the user\'s language'}.

Include:
1. Main response
2. 2-3 follow-up questions
3. Relevant recommendations if applicable
4. Emotional support if needed
5. Next steps

Format as JSON:
{
  "response": "string",
  "followUpQuestions": ["q1", "q2", "q3"],
  "recommendations": [],
  "emotionalSupport": {},
  "nextSteps": ["step1", "step2"]
}`;
  }

  private buildSafetyCheckPrompt(response: string, language: Language): string {
    const template = this.promptTemplates.get(language);
    return `Review the following response for safety and appropriateness:

Response: "${response}"

Check for:
- Harmful content
- Inappropriate advice
- Cultural insensitivity
- Safety concerns

Respond with JSON:
{
  "safe": true/false,
  "reason": "explanation if unsafe",
  "severity": "low/medium/high"
}`;
  }

  private parseIntentResponse(response: any): any {
    try {
      const text = response.candidates[0].content.parts[0].text;
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      return jsonMatch ? JSON.parse(jsonMatch[0]) : { intent: 'general_inquiry', confidence: 0.5 };
    } catch (error) {
      return { intent: 'general_inquiry', confidence: 0.5 };
    }
  }

  private parseAIResponse(response: any): any {
    try {
      const text = response.candidates[0].content.parts[0].text;
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      return jsonMatch ? JSON.parse(jsonMatch[0]) : { response: 'I understand your question. Could you please provide more details?' };
    } catch (error) {
      return { response: 'I understand your question. Could you please provide more details?' };
    }
  }

  private parseSafetyResponse(response: any): any {
    try {
      const text = response.candidates[0].content.parts[0].text;
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      return jsonMatch ? JSON.parse(jsonMatch[0]) : { safe: true };
    } catch (error) {
      return { safe: true };
    }
  }

  private calculateCost(tokens: number): number {
    const costPerToken = 0.00025 / 1000; // Gemini Pro pricing
    return tokens * costPerToken;
  }

  private getFallbackResponse(language: Language): any {
    const templates = {
      en: {
        response: 'I understand your question. Let me help you with that.',
        followUpQuestions: ['Could you tell me more?', 'What specific area interests you?'],
        recommendations: [],
        emotionalSupport: {},
        nextSteps: ['Let\'s explore your options', 'I\'ll provide personalized guidance'],
        tokens: 0,
        estimatedCost: 0
      },
      hi: {
        response: 'मैं आपका प्रश्न समझता हूँ। मुझे आपकी मदद करने दें।',
        followUpQuestions: ['क्या आप मुझे और बता सकते हैं?', 'कौन सा क्षेत्र आपको रुचिकर लगता है?'],
        recommendations: [],
        emotionalSupport: {},
        nextSteps: ['चलिए आपके विकल्पों की खोज करते हैं', 'मैं व्यक्तिगत मार्गदर्शन प्रदान करूंगा'],
        tokens: 0,
        estimatedCost: 0
      },
      ur: {
        response: 'میں آپ کا سوال سمجھتا ہوں۔ مجھے آپ کی مدد کرنے دیں۔',
        followUpQuestions: ['کیا آپ مجھے مزید بتا سکتے ہیں؟', 'کون سا شعبہ آپ کو دلچسپ لگتا ہے؟'],
        recommendations: [],
        emotionalSupport: {},
        nextSteps: ['آئیے آپ کے اختیارات کی تلاش کرتے ہیں', 'میں ذاتی رہنمائی فراہم کروں گا'],
        tokens: 0,
        estimatedCost: 0
      },
      doi: {
        response: 'मैं तुहाडा प्रश्न समझदा हां। मुझे तुहाडी मदद करने देवो।',
        followUpQuestions: ['क्या तुस मुझे और बता सकदे हो?', 'कौन सा क्षेत्र तुस नूं रुचिकर लगदा है?'],
        recommendations: [],
        emotionalSupport: {},
        nextSteps: ['चलिए तुहाडे विकल्पों की खोज करदे हैं', 'मैं व्यक्तिगत मार्गदर्शन प्रदान करूंगा'],
        tokens: 0,
        estimatedCost: 0
      }
    };

    return templates[language] || templates.en;
  }

  private getSafeAlternativeResponse(language: Language): string {
    const alternatives = {
      en: 'I understand your question. Let me provide you with appropriate guidance.',
      hi: 'मैं आपका प्रश्न समझता हूँ। मुझे आपको उचित मार्गदर्शन प्रदान करने दें।',
      ur: 'میں آپ کا سوال سمجھتا ہوں۔ مجھے آپ کو مناسب رہنمائی فراہم کرنے دیں۔',
      doi: 'मैं तुहाडा प्रश्न समझदा हां। मुझे तुस नूं उचित मार्गदर्शन प्रदान करने देवो।'
    };

    return alternatives[language] || alternatives.en;
  }

  private async handleEscalation(session: ConversationSession, escalationCheck: any): Promise<void> {
    // Implementation for handling escalation
    console.log(`Escalation needed for session ${session.id}: ${escalationCheck.reason}`);
  }

  private async trackPerformanceMetrics(responseTime: number, response: AICounselorResponse): Promise<void> {
    // Implementation for tracking performance metrics
  }

  private async trackSessionStart(session: ConversationSession): Promise<void> {
    // Implementation for tracking session start
  }

  private async trackSessionEnd(session: ConversationSession): Promise<void> {
    // Implementation for tracking session end
  }

  private async getUserProfile(userId: string): Promise<UserProfile | null> {
    // Implementation for getting user profile
    return null;
  }

  private getDefaultUserProfile(userId: string): UserProfile {
    return {
      id: userId,
      name: 'User',
      age: 18,
      location: 'India',
      education: 'high_school',
      interests: [],
      careerGoals: [],
      learningStyle: { visual: 5, auditory: 5, kinesthetic: 5, reading: 5, social: 5, solitary: 5 },
      culturalBackground: 'Indian',
      languagePreference: 'en',
      accessibility: { needs: [], accommodations: [] }
    };
  }

  private async getCulturalContext(background: string, language: Language): Promise<any> {
    // Implementation for getting cultural context
    return {};
  }

  private async getUserPreferences(userId: string): Promise<any> {
    // Implementation for getting user preferences
    return {};
  }

  private async getUserConstraints(userId: string): Promise<any> {
    // Implementation for getting user constraints
    return {};
  }

  private initializeSessionAnalytics(): any {
    return {
      responseTime: [],
      userSatisfaction: [],
      engagementMetrics: {
        averageResponseTime: 0,
        messageLength: 0,
        followUpRate: 0,
        sessionDuration: 0,
        topicSwitches: 0,
        emotionalTransitions: 0
      },
      costTracking: {
        totalTokens: 0,
        estimatedCost: 0,
        costPerMessage: 0,
        costPerMinute: 0,
        budgetUtilization: 0
      },
      safetyIncidents: [],
      escalationTriggers: []
    };
  }

  private async calculateSessionPerformance(sessionId: string): Promise<any> {
    // Implementation for calculating session performance
    return {};
  }

  private async getSessionRecommendations(sessionId: string): Promise<any[]> {
    // Implementation for getting session recommendations
    return [];
  }

  private async calculateOverallStats(): Promise<AICounselorStats> {
    // Implementation for calculating overall stats
    return this.getDefaultStats();
  }

  private getDefaultStats(): AICounselorStats {
    return {
      totalSessions: 0,
      activeSessions: 0,
      totalMessages: 0,
      averageSessionDuration: 0,
      userSatisfaction: 0,
      escalationRate: 0,
      costPerSession: 0,
      languageDistribution: { en: 0, hi: 0, ur: 0, doi: 0 },
      intentDistribution: {} as any,
      performanceMetrics: this.performanceMetrics
    };
  }
}
