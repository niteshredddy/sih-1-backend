// TypeScript interfaces for AI Career Counselor
// Comprehensive types for natural language processing, conversation management, and analytics

export interface IChatMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  originalLanguage?: 'english' | 'hindi' | 'urdu' | 'dogri';
  translatedContent?: string;
  timestamp: Date;
  
  // Message metadata
  messageType: 'text' | 'quick_reply' | 'card' | 'carousel' | 'file' | 'escalation';
  intent?: IDetectedIntent;
  entities?: IExtractedEntity[];
  sentiment?: ISentimentAnalysis;
  
  // AI processing
  processingTime?: number;
  confidence?: number;
  aiModel?: string;
  modelVersion?: string;
  
  // Safety and moderation
  safetyCheck?: ISafetyCheck;
  moderationFlags?: string[];
  
  // Context and references
  contextUsed?: string[];
  databaseQueries?: IDatabaseQuery[];
  recommendations?: IRecommendation[];
  
  metadata: {
    edited?: boolean;
    editedAt?: Date;
    flagged?: boolean;
    flagReason?: string;
    isDeleted?: boolean;
  };
}

export interface IConversation {
  id: string;
  userId: string;
  title?: string;
  status: 'active' | 'paused' | 'escalated' | 'completed' | 'archived';
  
  // Conversation context
  context: IConversationContext;
  summary?: string;
  tags?: string[];
  
  // Participants
  participants: Array<{
    id: string;
    role: 'user' | 'ai_counselor' | 'human_counselor';
    joinedAt: Date;
    leftAt?: Date;
  }>;
  
  // Language and localization
  primaryLanguage: 'english' | 'hindi' | 'urdu' | 'dogri';
  translationEnabled: boolean;
  culturalContext?: ICulturalContext;
  
  // Analytics
  analytics: IConversationAnalytics;
  
  // Escalation
  escalation?: IEscalationInfo;
  
  // Scheduling and follow-up
  scheduledFollowUp?: Date;
  reminderSet?: boolean;
  
  // Metadata
  createdAt: Date;
  updatedAt: Date;
  lastMessageAt?: Date;
  isActive: boolean;
}

export interface IConversationContext {
  // User profile context
  userProfile?: {
    academicLevel?: string;
    currentClass?: string;
    stream?: string;
    interests?: string[];
    careerGoals?: string[];
    location?: string;
    familyBackground?: any;
  };
  
  // Conversation history summary
  previousTopics?: string[];
  resolvedQueries?: string[];
  pendingActions?: string[];
  
  // Current session context
  currentTopic?: string;
  currentIntent?: string;
  sessionGoals?: string[];
  
  // AI memory
  importantFacts?: Array<{
    fact: string;
    confidence: number;
    timestamp: Date;
  }>;
  userPreferences?: Array<{
    preference: string;
    value: any;
    confidence: number;
  }>;
  
  // External data context
  recentCollegeSearches?: string[];
  recentCareerExploration?: string[];
  assessmentResults?: any[];
}

export interface IDetectedIntent {
  name: string;
  confidence: number;
  category: 'career_guidance' | 'college_search' | 'admission_help' | 'scholarship_info' | 
           'course_selection' | 'skill_development' | 'job_market' | 'personal_guidance' | 
           'technical_support' | 'general_chat' | 'escalation_request';
  
  parameters?: Record<string, any>;
  subIntents?: string[];
  
  // Context-aware intent refinement
  contextualRelevance?: number;
  previousIntentAlignment?: number;
}

export interface IExtractedEntity {
  entity: string;
  value: string;
  confidence: number;
  type: 'career' | 'college' | 'course' | 'location' | 'skill' | 'subject' | 
        'person' | 'organization' | 'date' | 'number' | 'percentage';
  
  // Entity linking
  linkedData?: {
    databaseId?: string;
    externalId?: string;
    additionalInfo?: any;
  };
  
  // Multilingual support
  originalLanguage?: string;
  normalizedValue?: string;
}

export interface ISentimentAnalysis {
  overall: 'positive' | 'negative' | 'neutral' | 'mixed';
  confidence: number;
  
  emotions?: Array<{
    emotion: 'joy' | 'sadness' | 'anger' | 'fear' | 'surprise' | 'confusion' | 'frustration' | 'excitement';
    intensity: number;
  }>;
  
  // Counseling-specific sentiment
  counselingIndicators?: {
    needsSupport?: number;
    confidenceLevel?: number;
    stressLevel?: number;
    motivationLevel?: number;
  };
}

export interface ISafetyCheck {
  passed: boolean;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  
  flags?: Array<{
    type: 'inappropriate_content' | 'personal_info' | 'harmful_advice' | 
          'misinformation' | 'spam' | 'harassment' | 'crisis_indicator';
    severity: number;
    description: string;
  }>;
  
  // Crisis detection
  crisisIndicators?: {
    mentalHealthConcern?: boolean;
    academicDistress?: boolean;
    familyIssues?: boolean;
    financialStress?: boolean;
    careerAnxiety?: boolean;
  };
  
  // Recommended actions
  recommendedActions?: string[];
  humanReviewRequired?: boolean;
}

export interface IDatabaseQuery {
  queryType: 'college_search' | 'career_lookup' | 'scheme_search' | 'course_info' | 'user_profile';
  query: string;
  parameters?: Record<string, any>;
  results?: any[];
  executionTime?: number;
  cached?: boolean;
}

export interface IRecommendation {
  id: string;
  type: 'college' | 'career' | 'course' | 'scholarship' | 'skill' | 'action';
  title: string;
  description: string;
  
  // Recommendation data
  data?: any;
  confidence: number;
  reasoning: string;
  
  // Personalization
  relevanceScore: number;
  personalizedMessage?: string;
  
  // Interaction tracking
  presented: boolean;
  presentedAt?: Date;
  clicked?: boolean;
  clickedAt?: Date;
  feedback?: {
    helpful: boolean;
    rating?: number;
    comment?: string;
  };
}

export interface ICulturalContext {
  region: 'kashmir' | 'jammu' | 'ladakh';
  culturalBackground?: string[];
  religiousContext?: string;
  languagePreferences?: string[];
  
  // Cultural considerations for counseling
  familyInvolvementLevel?: 'high' | 'medium' | 'low';
  traditionalValues?: boolean;
  modernAspiration?: boolean;
  
  // Communication style preferences
  formalityLevel?: 'formal' | 'semi_formal' | 'casual';
  directness?: 'direct' | 'indirect';
  supportStyle?: 'encouraging' | 'practical' | 'analytical';
}

export interface IConversationAnalytics {
  // Basic metrics
  messageCount: number;
  duration: number; // in minutes
  responseTime: {
    average: number;
    min: number;
    max: number;
  };
  
  // Engagement metrics
  userEngagement: {
    questionsAsked: number;
    recommendationsRequested: number;
    followUpQuestions: number;
    satisfactionIndicators: number;
  };
  
  // AI performance
  aiPerformance: {
    intentAccuracy: number;
    responseRelevance: number;
    userSatisfaction?: number;
    escalationTriggered: boolean;
  };
  
  // Topic analysis
  topicsDiscussed: Array<{
    topic: string;
    messageCount: number;
    timeSpent: number;
    resolution: 'resolved' | 'partial' | 'unresolved';
  }>;
  
  // Language usage
  languageStats: {
    primaryLanguage: string;
    languageSwitches: number;
    translationUsage: number;
  };
  
  // Outcome tracking
  outcomes: {
    goalsAchieved: string[];
    actionsPlanned: string[];
    followUpRequired: boolean;
    userSatisfaction?: number;
  };
}

export interface IEscalationInfo {
  triggered: boolean;
  triggeredAt?: Date;
  reason: 'user_request' | 'complex_query' | 'safety_concern' | 'ai_limitation' | 'technical_issue';
  
  // Escalation details
  priority: 'low' | 'medium' | 'high' | 'urgent';
  category: 'academic' | 'career' | 'personal' | 'technical' | 'administrative';
  description: string;
  
  // Human counselor assignment
  assignedCounselor?: {
    id: string;
    name: string;
    specialization: string[];
    assignedAt: Date;
  };
  
  // Escalation context
  contextSummary: string;
  aiLimitations: string[];
  userExpectations: string;
  
  // Resolution tracking
  status: 'pending' | 'assigned' | 'in_progress' | 'resolved' | 'closed';
  resolvedAt?: Date;
  resolution?: string;
  userFeedback?: {
    satisfied: boolean;
    rating: number;
    comment?: string;
  };
}

export interface IMultilingualSupport {
  // Language detection
  detectLanguage(text: string): Promise<{
    language: string;
    confidence: number;
    alternatives?: Array<{ language: string; confidence: number }>;
  }>;
  
  // Translation
  translate(text: string, targetLanguage: string, sourceLanguage?: string): Promise<{
    translatedText: string;
    confidence: number;
    originalLanguage: string;
  }>;
  
  // Cultural adaptation
  adaptCulturally(text: string, culturalContext: ICulturalContext): Promise<string>;
  
  // Language-specific processing
  processLanguageSpecific(text: string, language: string): Promise<{
    normalizedText: string;
    entities: IExtractedEntity[];
    sentiment: ISentimentAnalysis;
  }>;
}

export interface ICostMonitoring {
  // API usage tracking
  apiCalls: {
    gemini: number;
    translation: number;
    other: number;
  };
  
  // Token usage
  tokenUsage: {
    input: number;
    output: number;
    total: number;
  };
  
  // Cost calculation
  estimatedCost: {
    current: number;
    daily: number;
    monthly: number;
    currency: string;
  };
  
  // Budget management
  budget: {
    daily: number;
    monthly: number;
    alertThreshold: number;
    currentUsage: number;
  };
  
  // Optimization metrics
  optimization: {
    cacheHitRate: number;
    averageResponseTime: number;
    costPerConversation: number;
    costPerResolution: number;
  };
}

export interface IResponseOptimization {
  // Caching strategy
  cacheStrategy: {
    enabled: boolean;
    ttl: number;
    keyPattern: string;
  };
  
  // Response streaming
  streamingEnabled: boolean;
  chunkSize?: number;
  
  // Parallel processing
  parallelProcessing: {
    intentDetection: boolean;
    entityExtraction: boolean;
    databaseQueries: boolean;
    safetyChecks: boolean;
  };
  
  // Performance targets
  performanceTargets: {
    maxResponseTime: number; // 2 seconds
    targetCacheHitRate: number;
    maxConcurrentConversations: number;
  };
}

export interface IAICounselorService {
  // Core conversation methods
  processMessage(message: string, conversationId: string, userId: string): Promise<{
    response: string;
    recommendations?: IRecommendation[];
    followUpSuggestions?: string[];
    escalationRequired?: boolean;
  }>;
  
  // Context management
  updateContext(conversationId: string, context: Partial<IConversationContext>): Promise<void>;
  getContext(conversationId: string): Promise<IConversationContext>;
  
  // Multilingual support
  detectAndTranslate(text: string, targetLanguage?: string): Promise<{
    originalText: string;
    translatedText?: string;
    detectedLanguage: string;
  }>;
  
  // Analytics and monitoring
  getConversationAnalytics(conversationId: string): Promise<IConversationAnalytics>;
  getCostAnalytics(timeframe: 'daily' | 'weekly' | 'monthly'): Promise<ICostMonitoring>;
  
  // Safety and moderation
  moderateContent(content: string): Promise<ISafetyCheck>;
  checkEscalationCriteria(conversation: IConversation): Promise<boolean>;
  
  // Performance optimization
  optimizeResponse(query: string, context: IConversationContext): Promise<any>;
  warmCache(userId: string): Promise<void>;
}

// Configuration interfaces
export interface IAICounselorConfig {
  gemini: {
    apiKey: string;
    model: string;
    maxTokens: number;
    temperature: number;
    safetySettings: any[];
  };
  
  languages: {
    supported: string[];
    defaultLanguage: string;
    translationService: 'google' | 'azure' | 'aws';
  };
  
  performance: {
    maxResponseTime: number;
    cacheEnabled: boolean;
    cacheTTL: number;
    maxConcurrentConversations: number;
  };
  
  safety: {
    contentModerationEnabled: boolean;
    crisisDetectionEnabled: boolean;
    humanEscalationThreshold: number;
  };
  
  analytics: {
    trackingEnabled: boolean;
    retentionPeriod: number;
    anonymizeData: boolean;
  };
  
  costs: {
    dailyBudget: number;
    monthlyBudget: number;
    alertThreshold: number;
    currency: string;
  };
}

export interface AICounselorConfig {
  model: 'gemini-pro' | 'gemini-pro-vision';
  maxTokens: number;
  temperature: number;
  topK: number;
  topP: number;
  safetySettings: SafetySetting[];
  responseTimeLimit: number; // in milliseconds
  maxConversationLength: number;
  supportedLanguages: Language[];
  escalationThreshold: number;
  costLimitPerSession: number;
}

export interface SafetySetting {
  category: 'HARM_CATEGORY_HARASSMENT' | 'HARM_CATEGORY_HATE_SPEECH' | 'HARM_CATEGORY_SEXUALLY_EXPLICIT' | 'HARM_CATEGORY_DANGEROUS_CONTENT';
  threshold: 'BLOCK_NONE' | 'BLOCK_LOW_AND_ABOVE' | 'BLOCK_MEDIUM_AND_ABOVE' | 'BLOCK_HIGH_AND_ABOVE';
}

export type Language = 'en' | 'hi' | 'ur' | 'doi';

export interface LanguageConfig {
  code: Language;
  name: string;
  nativeName: string;
  culturalContext: string[];
  greetingPatterns: string[];
  formalityLevels: 'formal' | 'informal' | 'mixed';
}

export interface ConversationSession {
  id: string;
  userId: string;
  language: Language;
  startTime: Date;
  lastActivity: Date;
  messageCount: number;
  totalTokens: number;
  estimatedCost: number;
  escalationLevel: EscalationLevel;
  context: ConversationContext;
  analytics: SessionAnalytics;
  isActive: boolean;
}

export type EscalationLevel = 'ai_only' | 'ai_with_human_support' | 'human_escalation' | 'emergency_escalation';

export interface ConversationContext {
  userProfile: UserProfile;
  currentTopic: string;
  conversationFlow: ConversationFlow;
  emotionalState: EmotionalState;
  culturalContext: CulturalContext;
  intentHistory: IntentRecognition[];
  preferences: UserPreferences;
  constraints: UserConstraints;
}

export interface UserProfile {
  id: string;
  name: string;
  age: number;
  location: string;
  education: EducationLevel;
  interests: string[];
  careerGoals: CareerGoal[];
  learningStyle: LearningStyle;
  culturalBackground: string;
  languagePreference: Language;
  accessibility: AccessibilityNeeds;
}

export interface CareerGoal {
  field: string;
  role: string;
  timeline: 'short_term' | 'medium_term' | 'long_term';
  priority: 'high' | 'medium' | 'low';
  description: string;
}

export interface LearningStyle {
  visual: number; // 0-10
  auditory: number;
  kinesthetic: number;
  reading: number;
  social: number;
  solitary: number;
}

export interface CulturalContext {
  region: string;
  religion?: string;
  socialNorms: string[];
  familyValues: string[];
  careerAspirations: string[];
  taboos: string[];
  successMetrics: string[];
}

export interface IntentRecognition {
  timestamp: Date;
  userMessage: string;
  detectedIntent: IntentType;
  confidence: number;
  entities: Entity[];
  context: string;
}

export type IntentType = 
  | 'career_guidance'
  | 'course_recommendation'
  | 'skill_assessment'
  | 'college_search'
  | 'job_market_info'
  | 'personal_development'
  | 'emotional_support'
  | 'technical_question'
  | 'general_inquiry'
  | 'escalation_request';

export interface Entity {
  type: 'subject' | 'skill' | 'college' | 'career' | 'location' | 'time' | 'emotion';
  value: string;
  confidence: number;
  metadata?: Record<string, any>;
}

export interface EmotionalState {
  primary: Emotion;
  intensity: number; // 0-10
  secondary: Emotion[];
  triggers: string[];
  supportNeeded: boolean;
}

export type Emotion = 
  | 'confident' | 'anxious' | 'excited' | 'confused' | 'frustrated' 
  | 'hopeful' | 'overwhelmed' | 'determined' | 'uncertain' | 'motivated';

export interface ConversationFlow {
  currentPhase: ConversationPhase;
  nextPhase: ConversationPhase;
  phaseHistory: PhaseTransition[];
  branchingPoints: BranchingPoint[];
}

export type ConversationPhase = 
  | 'greeting' | 'assessment' | 'exploration' | 'guidance' | 'action_planning' 
  | 'closure' | 'escalation' | 'follow_up';

export interface PhaseTransition {
  from: ConversationPhase;
  to: ConversationPhase;
  timestamp: Date;
  trigger: string;
  userResponse: string;
}

export interface BranchingPoint {
  id: string;
  question: string;
  options: BranchingOption[];
  selectedOption?: string;
  timestamp: Date;
}

export interface BranchingOption {
  value: string;
  label: string;
  nextPhase: ConversationPhase;
  weight: number;
}

export interface UserPreferences {
  communicationStyle: 'direct' | 'supportive' | 'detailed' | 'brief';
  formalityLevel: 'casual' | 'semi_formal' | 'formal';
  responseLength: 'short' | 'medium' | 'long';
  examples: boolean;
  visualAids: boolean;
  followUpQuestions: boolean;
}

export interface UserConstraints {
  timeAvailability: string;
  budgetRange: { min: number; max: number; currency: string };
  locationConstraints: string[];
  familyConsiderations: string[];
  healthConstraints: string[];
  accessibilityNeeds: string[];
}

export interface SessionAnalytics {
  responseTime: number[]; // in milliseconds
  userSatisfaction: number[]; // 1-5 scale
  engagementMetrics: EngagementMetrics;
  costTracking: CostMetrics;
  safetyIncidents: SafetyIncident[];
  escalationTriggers: EscalationTrigger[];
}

export interface EngagementMetrics {
  averageResponseTime: number;
  messageLength: number;
  followUpRate: number;
  sessionDuration: number;
  topicSwitches: number;
  emotionalTransitions: number;
}

export interface CostMetrics {
  totalTokens: number;
  estimatedCost: number;
  costPerMessage: number;
  costPerMinute: number;
  budgetUtilization: number;
}

export interface SafetyIncident {
  timestamp: Date;
  type: 'inappropriate_content' | 'safety_concern' | 'escalation_needed';
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  actionTaken: string;
  resolved: boolean;
}

export interface EscalationTrigger {
  timestamp: Date;
  trigger: string;
  reason: string;
  escalationLevel: EscalationLevel;
  humanCounselorAssigned?: string;
  resolutionTime?: number;
}

export interface AICounselorResponse {
  id: string;
  sessionId: string;
  timestamp: Date;
  response: string;
  language: Language;
  intent: IntentType;
  confidence: number;
  followUpQuestions: string[];
  recommendations: CareerRecommendation[];
  emotionalSupport: EmotionalSupport;
  nextSteps: string[];
  escalationNeeded: boolean;
  cost: {
    tokens: number;
    estimatedCost: number;
  };
  safety: {
    flagged: boolean;
    reason?: string;
    action?: string;
  };
}

export interface CareerRecommendation {
  id: string;
  type: 'course' | 'college' | 'skill' | 'career_path' | 'resource';
  title: string;
  description: string;
  relevance: number; // 0-1
  confidence: number; // 0-1
  reasoning: string;
  actionItems: string[];
  timeline: string;
  resources: Resource[];
}

export interface Resource {
  type: 'website' | 'book' | 'course' | 'person' | 'organization';
  name: string;
  url?: string;
  description: string;
  relevance: number;
}

export interface EmotionalSupport {
  type: 'encouragement' | 'validation' | 'perspective' | 'coping_strategy';
  message: string;
  intensity: number; // 0-10
  culturalAppropriateness: number; // 0-10
}

export interface ConversationMemory {
  sessionId: string;
  userId: string;
  messages: ConversationMessage[];
  context: ConversationContext;
  analytics: SessionAnalytics;
  lastUpdated: Date;
  ttl: number; // time to live in seconds
}

export interface ConversationMessage {
  id: string;
  timestamp: Date;
  sender: 'user' | 'ai' | 'system';
  content: string;
  language: Language;
  intent?: IntentType;
  entities?: Entity[];
  emotionalContext?: EmotionalState;
  metadata?: Record<string, any>;
}

export interface MultilingualPrompt {
  language: Language;
  systemPrompt: string;
  culturalContext: string;
  greetingTemplates: string[];
  responseTemplates: Record<string, string>;
  escalationTemplates: string[];
  safetyFilters: string[];
}

export interface PerformanceMetrics {
  responseTime: {
    average: number;
    p95: number;
    p99: number;
    min: number;
    max: number;
  };
  accuracy: {
    intentRecognition: number;
    entityExtraction: number;
    responseRelevance: number;
    culturalAppropriateness: number;
  };
  cost: {
    totalSpent: number;
    costPerSession: number;
    costPerMessage: number;
    budgetUtilization: number;
  };
  safety: {
    incidentsCount: number;
    escalationRate: number;
    falsePositiveRate: number;
    responseTime: number;
  };
}

export interface AICounselorStats {
  totalSessions: number;
  activeSessions: number;
  totalMessages: number;
  averageSessionDuration: number;
  userSatisfaction: number;
  escalationRate: number;
  costPerSession: number;
  languageDistribution: Record<Language, number>;
  intentDistribution: Record<IntentType, number>;
  performanceMetrics: PerformanceMetrics;
}
