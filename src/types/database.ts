// TypeScript interfaces for all database schemas
// Optimized for AI integration and type safety

// ============= MONGODB INTERFACES =============

// User Interface
export interface IUser {
  _id?: string;
  userId: string;
  email: string;
  phone?: string;
  
  profile: {
    firstName: string;
    lastName: string;
    dateOfBirth: Date;
    gender: 'male' | 'female' | 'other' | 'prefer_not_to_say';
    avatar?: string;
    bio?: string;
  };

  location: {
    district: string;
    tehsil?: string;
    village?: string;
    pincode?: string;
    coordinates?: {
      latitude: number;
      longitude: number;
    };
  };

  role: 'student' | 'parent' | 'counselor' | 'admin' | 'data_manager';
  permissions: string[];

  academic?: {
    currentClass?: string;
    stream?: string;
    subjects?: string[];
    marks?: {
      class10?: { percentage: number; board: string; year: number };
      class12?: { percentage: number; board: string; year: number; stream: string };
      graduation?: { percentage: number; degree: string; university: string; year: number };
    };
    achievements?: string[];
    extracurricular?: string[];
  };

  family?: {
    fatherName?: string;
    motherName?: string;
    guardianName?: string;
    occupation?: {
      father?: string;
      mother?: string;
      guardian?: string;
    };
    annualIncome?: number;
    category?: 'general' | 'obc' | 'sc' | 'st' | 'ews' | 'other';
    isMinority?: boolean;
  };

  aiProfile?: {
    personalityType?: string;
    traits?: {
      openness: number;
      conscientiousness: number;
      extraversion: number;
      agreeableness: number;
      neuroticism: number;
    };
    interests?: Array<{ category: string; score: number }>;
    skills?: Array<{ skill: string; level: number; verified: boolean }>;
    careerAptitude?: Array<{ field: string; score: number; confidence: number }>;
    lastUpdated?: Date;
  };

  preferences?: {
    preferredLanguage: 'english' | 'hindi' | 'urdu' | 'kashmiri' | 'dogri';
    careerInterests?: string[];
    locationPreference?: 'local' | 'state' | 'national' | 'international';
    budgetRange?: { min: number; max: number };
    collegeType?: string[];
    notificationSettings?: {
      email: boolean;
      sms: boolean;
      push: boolean;
      aiRecommendations: boolean;
      careerUpdates: boolean;
      scholarshipAlerts: boolean;
    };
  };

  auth: {
    passwordHash: string;
    salt: string;
    emailVerified: boolean;
    phoneVerified: boolean;
    twoFactorEnabled: boolean;
    lastLogin?: Date;
    loginAttempts: number;
    lockUntil?: Date;
    resetPasswordToken?: string;
    resetPasswordExpires?: Date;
  };

  activity?: {
    totalLogins: number;
    totalAssessments: number;
    totalSearches: number;
    totalRecommendationsViewed: number;
    averageSessionDuration: number;
    lastActiveDate?: Date;
    engagementScore: number;
  };

  metadata: {
    createdAt: Date;
    updatedAt: Date;
    createdBy?: string;
    updatedBy?: string;
    version: number;
    isActive: boolean;
    isDeleted: boolean;
    deletedAt?: Date;
    source: 'web' | 'mobile' | 'admin' | 'import';
    tags?: string[];
  };
}

// AI Quiz Response Interface
export interface IAIQuizResponse {
  responseId: string;
  userId: string;
  
  quiz: {
    quizId: string;
    title: string;
    type: 'personality' | 'career_interest' | 'aptitude' | 'skills_assessment' | 'learning_style' | 'values_assessment' | 'emotional_intelligence';
    version: string;
    category: 'psychometric' | 'academic' | 'vocational' | 'behavioral';
  };

  responses: Array<{
    questionId: string;
    questionText: string;
    questionType: 'multiple_choice' | 'likert_scale' | 'ranking' | 'text' | 'boolean';
    answer: any;
    answerText?: string;
    responseTime?: number;
    confidence?: number;
  }>;

  aiAnalysis?: {
    geminiAnalysis?: {
      personalityInsights?: {
        primaryType?: string;
        secondaryType?: string;
        traits?: {
          openness: number;
          conscientiousness: number;
          extraversion: number;
          agreeableness: number;
          neuroticism: number;
        };
        strengths?: string[];
        developmentAreas?: string[];
        workingStyle?: string;
        communicationStyle?: string;
      };
      careerRecommendations?: Array<{
        careerField: string;
        matchScore: number;
        reasoning: string;
        requiredSkills: string[];
        educationPath: string;
        salaryRange?: { min: number; max: number; currency: string };
      }>;
      learningRecommendations?: Array<{
        subject: string;
        priority: 'high' | 'medium' | 'low';
        reason: string;
        resources: string[];
      }>;
      summary?: string;
      confidence?: number;
    };
    localAnalysis?: {
      scores?: Array<{ dimension: string; score: number; percentile: number }>;
      clusters?: string[];
      patterns?: string[];
    };
    finalResults?: {
      personalityProfile?: { type: string; confidence: number };
      topCareerMatches?: Array<{ career: string; score: number; category: string }>;
      skillGaps?: Array<{
        skill: string;
        currentLevel: number;
        requiredLevel: number;
        priority: 'high' | 'medium' | 'low';
      }>;
      developmentPlan?: Array<{
        area: string;
        actions: string[];
        timeline: string;
        resources: string[];
      }>;
    };
  };

  scoring?: {
    rawScores?: Array<{ category: string; score: number; maxScore: number; percentage: number }>;
    normalizedScores?: Array<{ category: string; zScore: number; percentile: number; grade: string }>;
    overallScore?: number;
    reliability?: number;
  };

  session: {
    startTime: Date;
    endTime: Date;
    duration: number;
    device: 'desktop' | 'tablet' | 'mobile';
    browser?: string;
    ipAddress?: string;
    location?: { country?: string; state?: string; city?: string };
    interruptions: number;
    completionRate: number;
  };

  validation?: {
    isValid: boolean;
    qualityScore?: number;
    flags?: string[];
    reviewRequired: boolean;
    reviewedBy?: string;
    reviewedAt?: Date;
    reviewNotes?: string;
  };

  trainingData?: {
    useForTraining: boolean;
    dataQuality: 'high' | 'medium' | 'low';
    annotations?: Array<{
      annotator: string;
      annotation: string;
      confidence: number;
      timestamp: Date;
    }>;
    feedbackProvided: boolean;
  };

  followUp?: {
    recommendationsShown?: Array<{
      type: string;
      content: string;
      timestamp: Date;
      clicked: boolean;
    }>;
    nextAssessmentSuggested?: string;
    nextAssessmentDate?: Date;
    counselorReferral?: {
      required: boolean;
      reason?: string;
      priority: 'high' | 'medium' | 'low';
    };
  };

  metadata: {
    createdAt: Date;
    updatedAt: Date;
    version: number;
    source: 'web' | 'mobile' | 'admin';
    isActive: boolean;
    isDeleted: boolean;
    tags?: string[];
  };
}

// ============= POSTGRESQL INTERFACES =============

export interface ICollege {
  id: string;
  college_code: string;
  name: string;
  short_name?: string;
  type: 'university' | 'college' | 'polytechnic' | 'school' | 'training_center' | 'research_institute';
  affiliation?: string;
  established_year?: number;
  
  // Location
  address: string;
  district: string;
  state: string;
  pincode?: string;
  latitude?: number;
  longitude?: number;
  
  // Contact
  phone?: string[];
  email?: string[];
  website?: string;
  
  // Academic
  total_students?: number;
  faculty_count?: number;
  student_faculty_ratio?: number;
  
  // Government Data
  ugc_code?: string;
  aishe_code?: string;
  naac_grade?: 'A++' | 'A+' | 'A' | 'B++' | 'B+' | 'B' | 'C' | 'D';
  naac_score?: number;
  nirf_ranking?: number;
  
  // Infrastructure
  total_area_acres?: number;
  built_up_area_sqft?: number;
  library_books?: number;
  computer_labs?: number;
  hostels?: number;
  hostel_capacity?: number;
  facilities?: string[];
  
  // Financial
  annual_fee_range_min?: number;
  annual_fee_range_max?: number;
  
  // Performance
  placement_rate?: number;
  average_package?: number;
  highest_package?: number;
  
  // Compliance
  is_government: boolean;
  is_aided: boolean;
  ugc_approved: boolean;
  aicte_approved: boolean;
  fire_noc: boolean;
  
  // AI and Data Management
  data_source: 'manual' | 'jk_education_dept' | 'ugc_api' | 'aicte_api' | 'naac_api' | 'ai_generated';
  verification_status: 'pending' | 'verified' | 'rejected' | 'needs_review';
  quality_score?: number;
  last_verified_at?: Date;
  
  // Search
  search_vector?: string;
  tags?: string[];
  
  // Metadata
  created_at: Date;
  updated_at: Date;
  created_by?: string;
  updated_by?: string;
  is_active: boolean;
  is_deleted: boolean;
  deleted_at?: Date;
}

export interface IDegreeProgram {
  id: string;
  college_id: string;
  program_code: string;
  name: string;
  short_name?: string;
  level: 'certificate' | 'diploma' | 'undergraduate' | 'postgraduate' | 'doctoral' | 'professional';
  
  duration_years: number;
  duration_semesters?: number;
  stream?: string;
  specialization?: string;
  
  eligibility_criteria?: string;
  minimum_percentage?: number;
  entrance_exam?: string;
  entrance_exam_required: boolean;
  
  // Seats
  total_seats?: number;
  general_seats?: number;
  obc_seats?: number;
  sc_seats?: number;
  st_seats?: number;
  ews_seats?: number;
  pwd_seats?: number;
  
  // Fees
  tuition_fee?: number;
  hostel_fee?: number;
  other_fees?: number;
  total_fee?: number;
  fee_currency: 'INR' | 'USD' | 'EUR';
  
  // Academic
  subjects?: string[];
  curriculum?: any;
  
  // Career Outcomes
  placement_rate?: number;
  average_salary?: number;
  top_recruiters?: string[];
  
  // AI Enhancement
  career_paths?: string[];
  skill_outcomes?: string[];
  industry_alignment?: string[];
  
  // Status
  admission_status: 'open' | 'closed' | 'upcoming' | 'waitlist';
  application_deadline?: Date;
  is_active: boolean;
  
  created_at: Date;
  updated_at: Date;
}

export interface ICareer {
  id: string;
  career_code: string;
  title: string;
  alternative_titles?: string[];
  category: 'technology' | 'healthcare' | 'education' | 'business' | 'arts' | 'science' | 'engineering' | 'agriculture' | 'tourism' | 'government' | 'defense' | 'media' | 'sports' | 'social_work';
  subcategory?: string;
  
  description?: string;
  responsibilities?: string[];
  work_environment?: string;
  typical_day?: string;
  
  // Requirements
  education_requirements?: string[];
  skill_requirements?: string[];
  experience_requirements?: string;
  certifications?: string[];
  
  // Salary (J&K specific)
  salary_entry_level_min?: number;
  salary_entry_level_max?: number;
  salary_mid_level_min?: number;
  salary_mid_level_max?: number;
  salary_senior_level_min?: number;
  salary_senior_level_max?: number;
  salary_currency: 'INR' | 'USD' | 'EUR';
  salary_location?: string;
  salary_last_updated?: Date;
  
  // Job Market
  job_outlook?: string;
  growth_rate?: number;
  demand_level?: string;
  competition_level?: string;
  available_positions?: number;
  
  // Government
  is_government_career: boolean;
  government_departments?: string[];
  government_schemes?: string[];
  
  // Industry
  industries?: string[];
  top_employers?: string[];
  work_locations?: string[];
  
  // AI Enhancement
  personality_fit?: string[];
  interest_areas?: string[];
  related_careers?: string[];
  career_progression?: any;
  
  data_source: 'manual' | 'jk_education_dept' | 'ugc_api' | 'aicte_api' | 'naac_api' | 'ai_generated';
  verification_status: 'pending' | 'verified' | 'rejected' | 'needs_review';
  last_updated?: Date;
  created_at: Date;
  updated_at: Date;
  is_active: boolean;
}

export interface IGovernmentScheme {
  id: string;
  scheme_code: string;
  name: string;
  type: 'scholarship' | 'loan' | 'grant' | 'fellowship' | 'subsidy';
  
  description?: string;
  provider: string;
  department?: string;
  level: 'central' | 'state' | 'district' | 'institutional';
  
  // Financial
  amount?: number;
  amount_type: 'fixed' | 'percentage' | 'variable' | 'full_coverage';
  currency: 'INR' | 'USD' | 'EUR';
  
  // Eligibility
  eligibility_criteria?: any;
  income_limit?: number;
  caste_categories?: string[];
  gender_eligibility?: 'male' | 'female' | 'transgender' | 'all';
  disability_support: boolean;
  minority_support: boolean;
  
  // Academic
  minimum_marks?: number;
  eligible_courses?: string[];
  eligible_levels?: string[];
  
  // Geographic
  eligible_districts?: string[];
  domicile_required: boolean;
  
  // Application
  application_process?: string;
  required_documents?: string[];
  application_fee?: number;
  application_deadline?: Date;
  selection_process?: string;
  
  benefits?: string[];
  additional_support?: string[];
  
  // Status
  is_active: boolean;
  total_beneficiaries?: number;
  annual_budget?: number;
  
  // AI Enhancement
  target_demographics?: any;
  success_rate?: number;
  
  launched_date?: Date;
  last_updated?: Date;
  created_at: Date;
  updated_at: Date;
}

// AI Training and Feedback Interfaces
export interface IAITrainingData {
  id: string;
  data_type: 'career_recommendation' | 'college_recommendation' | 'personality_analysis' | 'skill_assessment' | 'conversation_data' | 'user_feedback';
  
  input_data: any;
  expected_output?: any;
  actual_output?: any;
  
  user_demographics?: any;
  session_context?: any;
  
  data_quality_score?: number;
  human_verified: boolean;
  verified_by?: string;
  verified_at?: Date;
  
  model_version?: string;
  training_batch?: string;
  use_for_training: boolean;
  
  accuracy_score?: number;
  confidence_score?: number;
  user_satisfaction?: number;
  
  created_at: Date;
  updated_at: Date;
  tags?: string[];
}

export interface IAIFeedback {
  id: string;
  feedback_type: 'recommendation_rating' | 'conversation_rating' | 'accuracy_feedback' | 'relevance_feedback' | 'user_correction' | 'expert_review';
  
  reference_id?: string;
  reference_type?: string;
  user_id?: string;
  
  rating?: number;
  feedback_text?: string;
  improvement_suggestions?: string;
  
  accuracy_rating?: number;
  relevance_rating?: number;
  helpfulness_rating?: number;
  
  feedback_data?: any;
  
  processed: boolean;
  processed_at?: Date;
  processed_by?: string;
  action_taken?: string;
  
  created_at: Date;
  ip_address?: string;
  user_agent?: string;
}

// Database Connection Interfaces
export interface IMongoDBConfig {
  uri: string;
  dbName: string;
  options?: {
    useNewUrlParser?: boolean;
    useUnifiedTopology?: boolean;
    maxPoolSize?: number;
    serverSelectionTimeoutMS?: number;
    socketTimeoutMS?: number;
  };
}

export interface IPostgreSQLConfig {
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  ssl?: boolean;
  pool?: {
    min?: number;
    max?: number;
    idle?: number;
  };
}

// Query and Filter Interfaces
export interface ICollegeFilters {
  type?: string[];
  district?: string[];
  affiliation?: string[];
  establishedYear?: { min?: number; max?: number };
  naacGrade?: string[];
  facilities?: string[];
  feeRange?: { min?: number; max?: number };
  placementRate?: { min?: number; max?: number };
  isGovernment?: boolean;
}

export interface ICareerFilters {
  category?: string[];
  salaryRange?: { min?: number; max?: number };
  experienceLevel?: string[];
  isGovernmentCareer?: boolean;
  workLocation?: string[];
  educationLevel?: string[];
}

export interface ISearchQuery {
  query?: string;
  filters?: ICollegeFilters | ICareerFilters;
  sort?: {
    field: string;
    order: 'asc' | 'desc';
  };
  pagination?: {
    page: number;
    limit: number;
  };
}

// API Response Interfaces
export interface IAPIResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  errors?: any[];
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  timestamp: Date;
}

export interface ISearchResult<T> {
  data: T[];
  total: number;
  facets?: any;
  suggestions?: string[];
  took?: number;
}
