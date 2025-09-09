import { Language } from './aiCounselor';

// Academic Performance Assessment
export interface AcademicPerformance {
  id: string;
  studentId: string;
  academicYear: string;
  semester?: string;
  subjects: SubjectPerformance[];
  overallGPA: number;
  classRank?: number;
  totalStudents?: number;
  strengths: string[];
  weaknesses: string[];
  improvementAreas: string[];
  assessmentDate: Date;
  nextAssessmentDate: Date;
}

export interface SubjectPerformance {
  subject: string;
  grade: string;
  score: number;
  maxScore: number;
  percentage: number;
  rank?: number;
  teacherComments?: string;
  improvementSuggestions?: string[];
  difficultyLevel: 'easy' | 'medium' | 'hard';
  interestLevel: 'low' | 'medium' | 'high';
}

// Learning Goals and Objectives
export interface LearningGoal {
  id: string;
  studentId: string;
  title: string;
  description: string;
  category: GoalCategory;
  priority: 'low' | 'medium' | 'high' | 'critical';
  timeline: GoalTimeline;
  targetDate: Date;
  currentStatus: GoalStatus;
  progress: number; // 0-100
  milestones: Milestone[];
  dependencies: string[]; // IDs of dependent goals
  estimatedEffort: number; // hours
  actualEffort?: number;
  createdAt: Date;
  updatedAt: Date;
}

export type GoalCategory = 
  | 'academic_excellence'
  | 'college_preparation'
  | 'skill_development'
  | 'extracurricular'
  | 'career_exploration'
  | 'personal_growth'
  | 'competitive_exams'
  | 'language_learning';

export type GoalTimeline = 
  | 'short_term' // 1-3 months
  | 'medium_term' // 3-12 months
  | 'long_term'; // 1+ years

export type GoalStatus = 
  | 'not_started'
  | 'in_progress'
  | 'on_track'
  | 'at_risk'
  | 'completed'
  | 'paused';

// Milestones and Progress Tracking
export interface Milestone {
  id: string;
  goalId: string;
  title: string;
  description: string;
  targetDate: Date;
  completedDate?: Date;
  status: 'pending' | 'in_progress' | 'completed' | 'overdue';
  progress: number;
  weight: number; // importance for overall goal progress
  activities: MilestoneActivity[];
  celebration?: MilestoneCelebration;
}

export interface MilestoneActivity {
  id: string;
  milestoneId: string;
  title: string;
  description: string;
  type: 'study' | 'practice' | 'assessment' | 'project' | 'workshop' | 'exam';
  duration: number; // minutes
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  resources: LearningResource[];
  completed: boolean;
  completionDate?: Date;
  performance?: number; // 0-100
  feedback?: string;
}

export interface MilestoneCelebration {
  type: 'badge' | 'certificate' | 'points' | 'recognition';
  title: string;
  description: string;
  icon?: string;
  points?: number;
  unlockedAt: Date;
  shared: boolean; // whether shared with parents/guardians
}

// Learning Resources and Content
export interface LearningResource {
  id: string;
  title: string;
  description: string;
  type: ResourceType;
  url?: string;
  filePath?: string;
  thumbnail?: string;
  duration?: number; // minutes
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  subjects: string[];
  tags: string[];
  rating: number;
  reviewCount: number;
  cost: number;
  currency: string;
  platform: string;
  language: Language;
  accessibility: AccessibilityFeatures;
  lastUpdated: Date;
  popularity: number; // 0-100
  relevanceScore: number; // AI-calculated relevance
}

export type ResourceType = 
  | 'video_course'
  | 'ebook'
  | 'workshop'
  | 'online_tutorial'
  | 'practice_test'
  | 'study_material'
  | 'interactive_simulation'
  | 'podcast'
  | 'article'
  | 'webinar';

export interface AccessibilityFeatures {
  subtitles: boolean;
  audioDescription: boolean;
  screenReader: boolean;
  highContrast: boolean;
  keyboardNavigation: boolean;
  adjustableSpeed: boolean;
  offlineAccess: boolean;
}

// Online Learning Platform Integration
export interface LearningPlatform {
  id: string;
  name: string;
  description: string;
  url: string;
  apiKey?: string;
  apiSecret?: string;
  supportedSubjects: string[];
  supportedLanguages: Language[];
  pricing: PlatformPricing;
  features: PlatformFeature[];
  integrationStatus: 'active' | 'inactive' | 'pending';
  lastSync: Date;
  syncFrequency: number; // minutes
}

export interface PlatformPricing {
  model: 'free' | 'subscription' | 'pay_per_course' | 'enterprise';
  monthlyPrice?: number;
  yearlyPrice?: number;
  perCoursePrice?: number;
  currency: string;
  freeTierAvailable: boolean;
  freeTierLimits?: string[];
}

export interface PlatformFeature {
  name: string;
  description: string;
  available: boolean;
  premium: boolean;
  apiAccess: boolean;
}

// Progress Tracking and Analytics
export interface ProgressTracker {
  id: string;
  studentId: string;
  goalId: string;
  milestoneId?: string;
  activityId?: string;
  startTime: Date;
  endTime?: Date;
  duration: number; // minutes
  completed: boolean;
  performance: number; // 0-100
  accuracy?: number;
  speed?: number;
  attempts: number;
  maxAttempts?: number;
  feedback?: string;
  nextRecommendation?: string;
  difficultyAdjustment?: 'easier' | 'same' | 'harder';
}

export interface AcademicAnalytics {
  id: string;
  studentId: string;
  timeframe: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  startDate: Date;
  endDate: Date;
  studyTime: number; // total minutes
  goalsCompleted: number;
  milestonesAchieved: number;
  averagePerformance: number;
  improvementRate: number;
  consistencyScore: number;
  focusAreas: string[];
  achievements: Achievement[];
  recommendations: AIRecommendation[];
  generatedAt: Date;
}

// AI-Powered Recommendations
export interface AIRecommendation {
  id: string;
  studentId: string;
  type: RecommendationType;
  title: string;
  description: string;
  reasoning: string;
  confidence: number; // 0-100
  priority: 'low' | 'medium' | 'high' | 'critical';
  category: string;
  resources: LearningResource[];
  estimatedImpact: 'low' | 'medium' | 'high';
  timeToImplement: number; // days
  dependencies: string[];
  alternatives: string[];
  generatedBy: 'gemini_ai' | 'rule_based' | 'hybrid';
  createdAt: Date;
  expiresAt?: Date;
  accepted: boolean;
  implemented: boolean;
  feedback?: string;
}

export type RecommendationType = 
  | 'study_strategy'
  | 'resource_suggestion'
  | 'goal_adjustment'
  | 'timeline_optimization'
  | 'difficulty_adjustment'
  | 'collaboration_opportunity'
  | 'break_suggestion'
  | 'motivation_boost';

// Gamification System
export interface Achievement {
  id: string;
  studentId: string;
  title: string;
  description: string;
  category: AchievementCategory;
  icon: string;
  points: number;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  unlockedAt: Date;
  progress?: number; // for progressive achievements
  maxProgress?: number;
  shared: boolean;
  badgeUrl?: string;
}

export type AchievementCategory = 
  | 'academic_excellence'
  | 'consistency'
  | 'goal_achievement'
  | 'skill_mastery'
  | 'collaboration'
  | 'innovation'
  | 'leadership'
  | 'perseverance';

export interface GamificationProfile {
  id: string;
  studentId: string;
  totalPoints: number;
  level: number;
  experience: number;
  experienceToNextLevel: number;
  achievements: Achievement[];
  streak: number; // consecutive days
  longestStreak: number;
  weeklyGoal: number;
  weeklyProgress: number;
  rank: number;
  totalStudents: number;
  lastUpdated: Date;
}

// Timeline Optimization
export interface AcademicTimeline {
  id: string;
  studentId: string;
  targetCollege?: string;
  targetProgram?: string;
  admissionYear: number;
  currentGrade: number;
  timeline: TimelineEvent[];
  criticalPath: string[]; // event IDs
  bufferTime: number; // days
  flexibility: 'low' | 'medium' | 'high';
  lastOptimized: Date;
  optimizationReason?: string;
  aiSuggestions: TimelineOptimization[];
}

export interface TimelineEvent {
  id: string;
  title: string;
  description: string;
  type: 'exam' | 'application' | 'deadline' | 'milestone' | 'preparation';
  startDate: Date;
  endDate: Date;
  duration: number; // days
  priority: 'low' | 'medium' | 'high' | 'critical';
  dependencies: string[];
  status: 'pending' | 'in_progress' | 'completed' | 'overdue';
  progress: number;
  resources: LearningResource[];
  reminders: Reminder[];
}

export interface TimelineOptimization {
  id: string;
  timelineId: string;
  type: 'schedule_adjustment' | 'resource_reallocation' | 'priority_change' | 'deadline_extension';
  description: string;
  reasoning: string;
  impact: 'positive' | 'negative' | 'neutral';
  confidence: number;
  suggestedChanges: TimelineChange[];
  estimatedBenefit: string;
  risks: string[];
  implementationSteps: string[];
  generatedAt: Date;
}

export interface TimelineChange {
  eventId: string;
  changeType: 'date_shift' | 'duration_change' | 'priority_change' | 'resource_addition';
  oldValue: any;
  newValue: any;
  reason: string;
}

// Parent/Guardian Dashboard
export interface GuardianDashboard {
  id: string;
  guardianId: string;
  studentId: string;
  relationship: 'parent' | 'guardian' | 'mentor' | 'tutor';
  accessLevel: 'basic' | 'standard' | 'premium';
  notifications: GuardianNotification[];
  progressReports: ProgressReport[];
  communicationLog: CommunicationEntry[];
  lastAccessed: Date;
  preferences: GuardianPreferences;
}

export interface GuardianNotification {
  id: string;
  guardianId: string;
  type: 'milestone_achieved' | 'goal_completed' | 'performance_alert' | 'schedule_change' | 'resource_recommendation';
  title: string;
  message: string;
  priority: 'low' | 'medium' | 'high';
  read: boolean;
  actionRequired: boolean;
  actionUrl?: string;
  createdAt: Date;
  expiresAt?: Date;
}

export interface ProgressReport {
  id: string;
  guardianId: string;
  studentId: string;
  period: 'weekly' | 'monthly' | 'quarterly';
  startDate: Date;
  endDate: Date;
  summary: string;
  achievements: Achievement[];
  goalsProgress: GoalProgress[];
  recommendations: AIRecommendation[];
  nextSteps: string[];
  generatedAt: Date;
}

export interface GoalProgress {
  goalId: string;
  title: string;
  progress: number;
  status: GoalStatus;
  milestonesCompleted: number;
  totalMilestones: number;
  estimatedCompletion: Date;
  challenges: string[];
  supportNeeded: string[];
}

export interface CommunicationEntry {
  id: string;
  guardianId: string;
  studentId: string;
  type: 'progress_update' | 'concern_raised' | 'question_asked' | 'feedback_provided';
  message: string;
  response?: string;
  status: 'pending' | 'responded' | 'resolved';
  priority: 'low' | 'medium' | 'high';
  createdAt: Date;
  respondedAt?: Date;
  resolvedAt?: Date;
}

export interface GuardianPreferences {
  notificationFrequency: 'immediate' | 'daily' | 'weekly' | 'monthly';
  preferredChannels: ('email' | 'sms' | 'push' | 'in_app')[];
  progressReportFrequency: 'weekly' | 'monthly' | 'quarterly';
  achievementSharing: boolean;
  performanceAlerts: boolean;
  scheduleChangeNotifications: boolean;
  resourceRecommendations: boolean;
}

// Local Coaching Center Partnerships
export interface CoachingCenter {
  id: string;
  name: string;
  description: string;
  address: Address;
  contact: ContactInfo;
  subjects: string[];
  gradeLevels: number[];
  programs: CoachingProgram[];
  instructors: Instructor[];
  facilities: Facility[];
  pricing: PricingStructure;
  availability: AvailabilitySchedule;
  partnershipStatus: 'active' | 'pending' | 'inactive';
  rating: number;
  reviewCount: number;
  lastUpdated: Date;
}

export interface Address {
  street: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  coordinates?: {
    latitude: number;
    longitude: number;
  };
}

export interface ContactInfo {
  phone: string;
  email: string;
  website?: string;
  socialMedia?: Record<string, string>;
}

export interface CoachingProgram {
  id: string;
  name: string;
  description: string;
  subjects: string[];
  gradeLevels: number[];
  duration: number; // weeks
  schedule: string;
  maxStudents: number;
  currentEnrollment: number;
  price: number;
  currency: string;
  features: string[];
  outcomes: string[];
}

export interface Instructor {
  id: string;
  name: string;
  qualifications: string[];
  experience: number; // years
  subjects: string[];
  rating: number;
  reviewCount: number;
  bio: string;
  photo?: string;
}

export interface Facility {
  name: string;
  description: string;
  capacity: number;
  equipment: string[];
  availability: string;
}

export interface PricingStructure {
  model: 'per_class' | 'per_month' | 'per_program' | 'custom';
  basePrice: number;
  currency: string;
  discounts: Discount[];
  paymentOptions: PaymentOption[];
}

export interface Discount {
  type: 'early_bird' | 'bulk' | 'referral' | 'loyalty' | 'academic_excellence';
  percentage: number;
  conditions: string[];
  validUntil?: Date;
}

export interface PaymentOption {
  type: 'cash' | 'card' | 'online' | 'installment';
  description: string;
  additionalFees?: number;
}

export interface AvailabilitySchedule {
  days: ('monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday')[];
  timeSlots: TimeSlot[];
  holidays: Date[];
  specialHours?: Record<string, TimeSlot[]>;
}

export interface TimeSlot {
  startTime: string; // HH:MM format
  endTime: string;
  available: boolean;
}

// Gemini AI Integration
export interface GeminiAIRequest {
  studentId: string;
  context: {
    currentPerformance: AcademicPerformance;
    goals: LearningGoal[];
    progress: ProgressTracker[];
    preferences: StudentPreferences;
    constraints: StudentConstraints;
  };
  requestType: 'roadmap_optimization' | 'resource_recommendation' | 'goal_adjustment' | 'timeline_optimization' | 'performance_analysis';
  specificQuery?: string;
  language: Language;
  culturalContext?: string[];
}

export interface GeminiAIResponse {
  id: string;
  requestId: string;
  response: string;
  recommendations: AIRecommendation[];
  confidence: number;
  reasoning: string;
  followUpQuestions: string[];
  nextSteps: string[];
  estimatedImpact: string;
  risks: string[];
  alternatives: string[];
  generatedAt: Date;
  tokensUsed: number;
  cost: number;
}

// Student Preferences and Constraints
export interface StudentPreferences {
  learningStyle: LearningStyle;
  preferredSubjects: string[];
  preferredDifficulty: 'beginner' | 'intermediate' | 'advanced';
  preferredDuration: number; // minutes per session
  preferredTime: 'morning' | 'afternoon' | 'evening' | 'night';
  preferredDays: ('monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday')[];
  collaborationPreference: 'individual' | 'group' | 'mixed';
  technologyComfort: 'low' | 'medium' | 'high';
  languagePreference: Language;
  culturalPreferences: string[];
}

export interface LearningStyle {
  visual: number; // 0-10
  auditory: number;
  kinesthetic: number;
  reading: number;
  social: number;
  solitary: number;
}

export interface StudentConstraints {
  timeConstraints: TimeConstraint[];
  financialConstraints: FinancialConstraint;
  accessibilityConstraints: AccessibilityConstraint[];
  locationConstraints: LocationConstraint;
  healthConstraints: HealthConstraint[];
}

export interface TimeConstraint {
  type: 'school_schedule' | 'extracurricular' | 'family_commitment' | 'work' | 'other';
  description: string;
  startTime: string;
  endTime: string;
  days: string[];
  priority: 'low' | 'medium' | 'high';
}

export interface FinancialConstraint {
  monthlyBudget: number;
  currency: string;
  preferredPaymentModel: 'free' | 'subscription' | 'pay_per_course' | 'scholarship';
  scholarshipEligibility: boolean;
  scholarshipDetails?: string[];
}

export interface AccessibilityConstraint {
  type: 'visual' | 'auditory' | 'mobility' | 'cognitive' | 'other';
  description: string;
  accommodations: string[];
  severity: 'mild' | 'moderate' | 'severe';
}

export interface LocationConstraint {
  city: string;
  state: string;
  country: string;
  travelRadius: number; // km
  onlinePreference: boolean;
  hybridPreference: boolean;
}

export interface HealthConstraint {
  type: 'physical' | 'mental' | 'chronic' | 'temporary';
  description: string;
  accommodations: string[];
  severity: 'mild' | 'moderate' | 'severe';
  temporary: boolean;
  expectedRecoveryDate?: Date;
}

// System Configuration
export interface AcademicRoadmapConfig {
  id: string;
  systemName: string;
  version: string;
  geminiAI: {
    apiKey: string;
    model: string;
    maxTokens: number;
    temperature: number;
    responseTimeLimit: number;
  };
  gamification: {
    enabled: boolean;
    pointMultipliers: Record<string, number>;
    levelThresholds: number[];
    achievementCategories: AchievementCategory[];
  };
  notifications: {
    enabled: boolean;
    channels: string[];
    frequencies: string[];
    templates: Record<string, string>;
  };
  integrations: {
    learningPlatforms: string[];
    calendarSystems: string[];
    communicationTools: string[];
    analyticsTools: string[];
  };
  privacy: {
    dataRetentionDays: number;
    anonymizationEnabled: boolean;
    sharingPreferences: Record<string, boolean>;
    gdprCompliant: boolean;
  };
  performance: {
    cacheTTL: number;
    batchProcessingEnabled: boolean;
    realTimeUpdates: boolean;
    optimizationFrequency: number;
  };
}
