export interface Career {
  id: string;
  title: string;
  description: string;
  sector: string;
  salaryRange: {
    min: number;
    max: number;
    currency: string;
    experience: string;
  };
  requiredDegrees: string[];
  skills: string[];
  growthRate: number;
  jobSecurity: 'low' | 'medium' | 'high';
  workLifeBalance: number;
  metadata?: {
    createdAt: Date;
    updatedAt: Date;
    version: number;
    dataSource: DataSource;
    verificationStatus: VerificationStatus;
    qualityScore: number;
    tags: string[];
  };
}

export interface Subject {
  id: string;
  name: string;
  stream: string;
  description: string;
  prerequisites: string[];
}

export interface Degree {
  id: string;
  name: string;
  type: 'undergraduate' | 'postgraduate' | 'diploma';
  duration: number;
  subjects: string[];
  description: string;
  eligibility: string[];
  topColleges: string[];
}

export interface CareerSearchQuery {
  searchQuery?: string;
  filters?: {
    sector?: string[];
    salaryRange?: {
      min: number;
      max: number;
    };
    skills?: string[];
  };
  sort?: {
    field: string;
    order: 'asc' | 'desc';
  };
  pagination?: {
    page: number;
    limit: number;
  };
}

export interface CareerSearchResponse {
  success: boolean;
  data: Career[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  facets?: {
    sectors: { [key: string]: number };
    skills: { [key: string]: number };
  };
  metadata: {
    timestamp: Date;
    version: string;
    requestId: string;
  };
  errors?: string[];
  message?: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  errors?: string[];
}

export enum DataSource {
  MANUAL = 'manual',
  ONET_API = 'onet_api',
  LINKEDIN = 'linkedin',
  GLASSDOOR = 'glassdoor',
  EXTERNAL_API = 'external_api'
}

export enum VerificationStatus {
  PENDING = 'pending',
  VERIFIED = 'verified',
  REJECTED = 'rejected'
}
