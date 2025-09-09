// Core recommendation types and interfaces
export interface UserProfile {
  id: string;
  preferences: UserPreferences;
  academicHistory: AcademicRecord[];
  quizResults: QuizResult[];
  interactions: UserInteraction[];
  demographics: Demographics;
  goals: CareerGoal[];
  constraints: UserConstraints;
}

export interface UserPreferences {
  subjects: string[];
  careerFields: string[];
  locationPreference: LocationPreference;
  studyMode: 'online' | 'offline' | 'hybrid';
  budgetRange: BudgetRange;
  timeCommitment: 'full-time' | 'part-time' | 'flexible';
  difficultyLevel: 'beginner' | 'intermediate' | 'advanced';
  learningStyle: 'visual' | 'auditory' | 'kinesthetic' | 'reading';
}

export interface LocationPreference {
  preferredStates: string[];
  preferredCities: string[];
  maxDistance: number; // in kilometers
  willingToRelocate: boolean;
  internationalOptions: boolean;
}

export interface BudgetRange {
  min: number;
  max: number;
  currency: 'INR' | 'USD';
  includesLiving: boolean;
  scholarshipEligible: boolean;
}

export interface AcademicRecord {
  level: 'high_school' | 'undergraduate' | 'postgraduate';
  institution: string;
  field: string;
  gpa: number;
  maxGpa: number;
  subjects: SubjectGrade[];
  achievements: string[];
  year: number;
}

export interface SubjectGrade {
  subject: string;
  grade: string;
  score: number;
  maxScore: number;
}

export interface QuizResult {
  quizId: string;
  quizType: 'personality' | 'aptitude' | 'interest' | 'skill';
  responses: QuizResponse[];
  scores: QuizScore[];
  timestamp: Date;
  completionTime: number; // in seconds
}

export interface QuizResponse {
  questionId: string;
  answer: string | number | string[];
  confidence: number; // 1-5 scale
  timeSpent: number; // in seconds
}

export interface QuizScore {
  dimension: string;
  score: number;
  percentile: number;
  interpretation: string;
}

export interface UserInteraction {
  type: 'view' | 'like' | 'save' | 'apply' | 'share' | 'compare';
  itemType: 'course' | 'college' | 'career' | 'article';
  itemId: string;
  timestamp: Date;
  duration: number; // in seconds
  context: Record<string, any>;
  rating?: number; // 1-5 scale
}

export interface Demographics {
  age: number;
  gender: 'male' | 'female' | 'other' | 'prefer_not_to_say';
  location: {
    state: string;
    city: string;
    country: string;
  };
  socioeconomicStatus: 'low' | 'middle' | 'high';
  parentEducation: string;
  familyIncome: BudgetRange;
}

export interface CareerGoal {
  field: string;
  role: string;
  timeline: number; // years
  priority: number; // 1-5 scale
  flexibility: number; // 1-5 scale
  reasoning: string;
}

export interface UserConstraints {
  timeConstraints: string[];
  financialConstraints: string[];
  geographicalConstraints: string[];
  familyConstraints: string[];
  healthConstraints: string[];
}

// Course and content metadata
export interface CourseMetadata {
  id: string;
  title: string;
  description: string;
  provider: string;
  category: string;
  subcategory: string;
  level: 'beginner' | 'intermediate' | 'advanced';
  duration: number; // in hours
  format: 'online' | 'offline' | 'hybrid';
  prerequisites: string[];
  skills: Skill[];
  outcomes: LearningOutcome[];
  ratings: CourseRating;
  pricing: CoursePricing;
  schedule: CourseSchedule;
  accreditation: Accreditation[];
  tags: string[];
  language: string[];
  features: CourseFeature[];
}

export interface Skill {
  name: string;
  level: 'basic' | 'intermediate' | 'advanced';
  category: string;
  marketDemand: number; // 1-100 scale
  salaryImpact: number; // percentage increase
}

export interface LearningOutcome {
  description: string;
  skillsGained: string[];
  competencyLevel: string;
  assessmentMethod: string;
}

export interface CourseRating {
  overall: number;
  difficulty: number;
  quality: number;
  value: number;
  support: number;
  totalReviews: number;
  distribution: Record<number, number>; // star -> count
}

export interface CoursePricing {
  amount: number;
  currency: string;
  type: 'one-time' | 'subscription' | 'installment';
  discounts: Discount[];
  scholarships: Scholarship[];
  refundPolicy: string;
}

export interface Discount {
  type: string;
  amount: number;
  isPercentage: boolean;
  validUntil: Date;
  conditions: string[];
}

export interface Scholarship {
  name: string;
  amount: number;
  isPercentage: boolean;
  eligibility: string[];
  deadline: Date;
}

export interface CourseSchedule {
  startDate: Date;
  endDate: Date;
  flexibility: 'fixed' | 'self-paced' | 'cohort-based';
  timeCommitment: number; // hours per week
  liveSessionsRequired: boolean;
}

export interface Accreditation {
  body: string;
  type: string;
  validUntil: Date;
  recognition: string[];
}

export interface CourseFeature {
  name: string;
  description: string;
  isAvailable: boolean;
  additionalCost?: number;
}

// Recommendation models and algorithms
export interface RecommendationRequest {
  userId: string;
  type: 'course' | 'career' | 'college' | 'skill';
  context: RecommendationContext;
  filters: RecommendationFilters;
  limit: number;
  offset: number;
  algorithm?: RecommendationAlgorithm;
  explainability: boolean;
}

export interface RecommendationContext {
  currentPage: string;
  sessionId: string;
  previousRecommendations: string[];
  userIntent: string;
  timeOfDay: string;
  deviceType: string;
  urgency: 'low' | 'medium' | 'high';
}

export interface RecommendationFilters {
  categories: string[];
  priceRange: BudgetRange;
  duration: { min: number; max: number };
  difficulty: string[];
  format: string[];
  location: string[];
  rating: { min: number };
  availability: Date;
}

export type RecommendationAlgorithm = 
  | 'collaborative_filtering'
  | 'content_based'
  | 'hybrid'
  | 'matrix_factorization'
  | 'deep_learning'
  | 'gemini_ai';

export interface Recommendation {
  id: string;
  itemId: string;
  itemType: 'course' | 'career' | 'college' | 'skill';
  score: number;
  confidence: number;
  reasoning: RecommendationReasoning;
  metadata: CourseMetadata | any;
  personalizedFeatures: PersonalizedFeature[];
  alternatives: AlternativeRecommendation[];
  timestamp: Date;
  algorithmUsed: RecommendationAlgorithm;
  abTestGroup?: string;
}

export interface RecommendationReasoning {
  primaryFactors: ReasoningFactor[];
  secondaryFactors: ReasoningFactor[];
  userMatchScore: number;
  contentMatchScore: number;
  popularityScore: number;
  noveltyScore: number;
  explanation: string;
  geminiInsights?: string;
}

export interface ReasoningFactor {
  factor: string;
  weight: number;
  contribution: number;
  description: string;
}

export interface PersonalizedFeature {
  feature: string;
  value: string;
  relevanceScore: number;
  explanation: string;
}

export interface AlternativeRecommendation {
  itemId: string;
  reason: string;
  score: number;
}

// Machine Learning Models
export interface MLModel {
  id: string;
  name: string;
  type: 'collaborative_filtering' | 'content_based' | 'neural_network' | 'ensemble';
  version: string;
  accuracy: ModelMetrics;
  trainingData: TrainingDataInfo;
  features: ModelFeature[];
  hyperparameters: Record<string, any>;
  lastTrained: Date;
  status: 'training' | 'ready' | 'deprecated';
}

export interface ModelMetrics {
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  auc: number;
  ndcg: number; // Normalized Discounted Cumulative Gain
  map: number; // Mean Average Precision
  coverage: number;
  diversity: number;
  novelty: number;
}

export interface TrainingDataInfo {
  userCount: number;
  itemCount: number;
  interactionCount: number;
  sparsity: number;
  lastUpdated: Date;
  dataQuality: number;
}

export interface ModelFeature {
  name: string;
  type: 'categorical' | 'numerical' | 'text' | 'embedding';
  importance: number;
  description: string;
}

// A/B Testing Framework
export interface ABTest {
  id: string;
  name: string;
  description: string;
  status: 'draft' | 'running' | 'paused' | 'completed';
  startDate: Date;
  endDate: Date;
  variants: ABTestVariant[];
  metrics: ABTestMetric[];
  targetAudience: AudienceSegment;
  trafficAllocation: number; // percentage
  results?: ABTestResults;
}

export interface ABTestVariant {
  id: string;
  name: string;
  description: string;
  algorithm: RecommendationAlgorithm;
  parameters: Record<string, any>;
  trafficPercentage: number;
}

export interface ABTestMetric {
  name: string;
  type: 'conversion' | 'engagement' | 'revenue' | 'satisfaction';
  target: number;
  weight: number;
}

export interface AudienceSegment {
  criteria: SegmentCriteria[];
  size: number;
  description: string;
}

export interface SegmentCriteria {
  field: string;
  operator: 'equals' | 'contains' | 'greater_than' | 'less_than' | 'in';
  value: any;
}

export interface ABTestResults {
  variants: VariantResults[];
  winner?: string;
  confidence: number;
  significance: number;
  recommendation: string;
}

export interface VariantResults {
  variantId: string;
  metrics: Record<string, number>;
  userCount: number;
  conversionRate: number;
  engagementRate: number;
  revenuePerUser: number;
  satisfactionScore: number;
}

// Performance Analytics
export interface RecommendationAnalytics {
  userId?: string;
  timeRange: DateRange;
  metrics: AnalyticsMetrics;
  breakdowns: AnalyticsBreakdown[];
  trends: AnalyticsTrend[];
  insights: AnalyticsInsight[];
}

export interface DateRange {
  start: Date;
  end: Date;
  granularity: 'hour' | 'day' | 'week' | 'month';
}

export interface AnalyticsMetrics {
  totalRecommendations: number;
  clickThroughRate: number;
  conversionRate: number;
  engagementRate: number;
  averageRating: number;
  revenueGenerated: number;
  costPerRecommendation: number;
  returnOnInvestment: number;
}

export interface AnalyticsBreakdown {
  dimension: string;
  values: Record<string, number>;
}

export interface AnalyticsTrend {
  metric: string;
  dataPoints: TrendDataPoint[];
  trend: 'increasing' | 'decreasing' | 'stable';
  changePercentage: number;
}

export interface TrendDataPoint {
  timestamp: Date;
  value: number;
}

export interface AnalyticsInsight {
  type: 'opportunity' | 'issue' | 'trend' | 'anomaly';
  title: string;
  description: string;
  impact: 'low' | 'medium' | 'high';
  actionable: boolean;
  recommendations: string[];
}

// Bias Detection and Fairness
export interface BiasMetrics {
  overallFairness: number;
  groupFairness: GroupFairnessMetric[];
  individualFairness: number;
  equalOpportunity: number;
  demographicParity: number;
  calibration: number;
  recommendations: FairnessRecommendation[];
}

export interface GroupFairnessMetric {
  group: string;
  metric: string;
  value: number;
  benchmark: number;
  status: 'fair' | 'biased' | 'unknown';
}

export interface FairnessRecommendation {
  issue: string;
  severity: 'low' | 'medium' | 'high';
  description: string;
  solutions: string[];
}

// Caching and Performance
export interface CacheConfig {
  ttl: number; // time to live in seconds
  maxSize: number; // maximum cache size
  strategy: 'lru' | 'lfu' | 'ttl' | 'adaptive';
  warmupEnabled: boolean;
  compressionEnabled: boolean;
}

export interface CacheMetrics {
  hitRate: number;
  missRate: number;
  evictionRate: number;
  averageResponseTime: number;
  memoryUsage: number;
  costSavings: number;
}

// Gemini AI Integration
export interface GeminiRecommendationRequest {
  userProfile: UserProfile;
  context: RecommendationContext;
  availableItems: any[];
  requestType: 'recommendation' | 'explanation' | 'conversation';
  conversationHistory?: ConversationMessage[];
}

export interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface GeminiRecommendationResponse {
  recommendations: Recommendation[];
  explanation: string;
  conversationalResponse?: string;
  followUpQuestions?: string[];
  confidence: number;
  reasoning: string;
  alternatives: AlternativeRecommendation[];
}

// Cost Optimization
export interface CostOptimizationConfig {
  maxDailyCost: number;
  priorityLevels: PriorityLevel[];
  cachingStrategy: CacheConfig;
  batchProcessing: boolean;
  fallbackStrategies: FallbackStrategy[];
}

export interface PriorityLevel {
  level: 'high' | 'medium' | 'low';
  maxCostPerRequest: number;
  features: string[];
}

export interface FallbackStrategy {
  trigger: 'cost_limit' | 'api_error' | 'timeout';
  action: 'cache' | 'simple_algorithm' | 'default_recommendations';
  parameters: Record<string, any>;
}

export interface CostMetrics {
  totalCost: number;
  costPerRecommendation: number;
  costPerUser: number;
  apiCallCount: number;
  cacheHitSavings: number;
  optimizationSavings: number;
}

// API Response Types
export interface RecommendationResponse {
  success: boolean;
  data: {
    recommendations: Recommendation[];
    totalCount: number;
    hasMore: boolean;
    nextOffset?: number;
    analytics?: RecommendationAnalytics;
    abTestInfo?: {
      testId: string;
      variantId: string;
    };
  };
  message: string;
  metadata: {
    requestId: string;
    processingTime: number;
    algorithm: RecommendationAlgorithm;
    cacheHit: boolean;
    cost: number;
  };
}

export interface ConversationResponse {
  success: boolean;
  data: {
    response: string;
    recommendations?: Recommendation[];
    followUpQuestions: string[];
    conversationId: string;
    context: Record<string, any>;
  };
  message: string;
  metadata: {
    requestId: string;
    processingTime: number;
    tokensUsed: number;
    cost: number;
  };
}
