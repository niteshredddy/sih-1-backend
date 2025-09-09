export interface College {
  id: string;
  name: string;
  shortName?: string;
  type: CollegeType;
  affiliation: string;
  establishedYear: number;
  status: CollegeStatus;
  
  // Contact Information
  contact: {
    address: Address;
    phone: string[];
    email: string[];
    website?: string;
    socialMedia?: SocialMediaLinks;
  };
  
  // Location Data
  location: {
    coordinates: {
      latitude: number;
      longitude: number;
    };
    district: string;
    state: string;
    pincode: string;
    nearbyLandmarks?: string[];
  };
  
  // Academic Information
  academics: {
    courses: Course[];
    departments: Department[];
    accreditation: Accreditation[];
    rankings?: Ranking[];
    admissionProcess: AdmissionProcess;
  };
  
  // Infrastructure
  infrastructure: {
    totalArea?: number; // in acres
    builtUpArea?: number; // in sq ft
    facilities: Facility[];
    hostels: HostelInfo[];
    library: LibraryInfo;
    laboratories: Laboratory[];
    sportsComplex?: SportsComplex;
  };
  
  // Statistics
  statistics: {
    totalStudents: number;
    facultyCount: number;
    studentFacultyRatio: number;
    placementRate?: number;
    averagePackage?: number;
    highestPackage?: number;
  };
  
  // Financial Information
  fees: {
    tuitionFee: FeeStructure;
    hostelFee?: FeeStructure;
    otherFees: FeeStructure;
    scholarships: Scholarship[];
  };
  
  // Government Data
  governmentData: {
    aisheCode?: string; // All India Survey on Higher Education
    ugcCode?: string;
    naacGrade?: string;
    nirf?: number; // National Institutional Ranking Framework
    jkBoseAffiliation?: string;
    lastInspectionDate?: Date;
    complianceStatus: ComplianceStatus;
  };
  
  // Data Management
  metadata: {
    createdAt: Date;
    updatedAt: Date;
    version: number;
    dataSource: DataSource;
    verificationStatus: VerificationStatus;
    lastSyncAt?: Date;
    qualityScore: number; // 0-100
    tags: string[];
  };
}

export interface Course {
  id: string;
  name: string;
  code: string;
  degree: DegreeType;
  duration: number; // in years
  seats: number;
  eligibility: string[];
  syllabus?: string;
  fees: number;
  department: string;
  isActive: boolean;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  headOfDepartment: string;
  facultyCount: number;
  establishedYear: number;
  courses: string[]; // Course IDs
}

export interface Address {
  street: string;
  area: string;
  city: string;
  district: string;
  state: string;
  country: string;
  pincode: string;
  landmark?: string;
}

export interface SocialMediaLinks {
  facebook?: string;
  twitter?: string;
  instagram?: string;
  linkedin?: string;
  youtube?: string;
}

export interface Accreditation {
  body: string; // NAAC, NBA, etc.
  grade: string;
  validFrom: Date;
  validUntil: Date;
  certificateUrl?: string;
}

export interface Ranking {
  agency: string; // NIRF, India Today, etc.
  rank: number;
  category: string;
  year: number;
}

export interface AdmissionProcess {
  applicationStartDate: Date;
  applicationEndDate: Date;
  entranceExams: string[];
  selectionCriteria: string[];
  reservationPolicy: ReservationPolicy;
  admissionHelpline: string[];
}

export interface ReservationPolicy {
  general: number;
  obc: number;
  sc: number;
  st: number;
  ews: number;
  pwd: number;
  kashmiriMigrant?: number;
}

export interface Facility {
  name: string;
  type: FacilityType;
  capacity?: number;
  description?: string;
  isAvailable: boolean;
}

export interface HostelInfo {
  name: string;
  type: 'boys' | 'girls' | 'mixed';
  capacity: number;
  fees: number;
  facilities: string[];
  isAvailable: boolean;
}

export interface LibraryInfo {
  name: string;
  totalBooks: number;
  digitalResources: number;
  readingRoomCapacity: number;
  workingHours: string;
  facilities: string[];
}

export interface Laboratory {
  name: string;
  department: string;
  equipment: string[];
  capacity: number;
  isOperational: boolean;
}

export interface SportsComplex {
  facilities: string[];
  playgrounds: string[];
  gymnasium: boolean;
  swimmingPool: boolean;
}

export interface FeeStructure {
  amount: number;
  currency: string;
  frequency: 'annual' | 'semester' | 'monthly';
  breakdown?: FeeBreakdown[];
}

export interface FeeBreakdown {
  component: string;
  amount: number;
  mandatory: boolean;
}

export interface Scholarship {
  name: string;
  type: 'merit' | 'need' | 'category' | 'government';
  amount: number;
  eligibility: string[];
  provider: string;
  applicationDeadline?: Date;
}

export interface ComplianceStatus {
  ugc: boolean;
  aicte: boolean;
  naac: boolean;
  nba: boolean;
  jkBose: boolean;
  fireNoc: boolean;
  environmentClearance: boolean;
  lastAuditDate?: Date;
}

// Enums
export enum CollegeType {
  GOVERNMENT = 'government',
  PRIVATE = 'private',
  AIDED = 'aided',
  AUTONOMOUS = 'autonomous',
  DEEMED = 'deemed',
  CENTRAL = 'central'
}

export enum CollegeStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  UNDER_CONSTRUCTION = 'under_construction',
  TEMPORARILY_CLOSED = 'temporarily_closed',
  PERMANENTLY_CLOSED = 'permanently_closed'
}

export enum DegreeType {
  DIPLOMA = 'diploma',
  UNDERGRADUATE = 'undergraduate',
  POSTGRADUATE = 'postgraduate',
  DOCTORAL = 'doctoral',
  CERTIFICATE = 'certificate'
}

export enum FacilityType {
  ACADEMIC = 'academic',
  RECREATIONAL = 'recreational',
  MEDICAL = 'medical',
  TRANSPORT = 'transport',
  DINING = 'dining',
  ACCOMMODATION = 'accommodation',
  TECHNOLOGY = 'technology'
}

export enum DataSource {
  MANUAL = 'manual',
  JK_EDUCATION_DEPT = 'jk_education_dept',
  UGC_API = 'ugc_api',
  AICTE_API = 'aicte_api',
  NAAC_API = 'naac_api',
  BULK_IMPORT = 'bulk_import',
  WEB_SCRAPING = 'web_scraping'
}

export enum VerificationStatus {
  VERIFIED = 'verified',
  PENDING = 'pending',
  REJECTED = 'rejected',
  NEEDS_REVIEW = 'needs_review'
}

// Search and Filter Interfaces
export interface CollegeSearchQuery {
  query?: string;
  filters?: CollegeFilters;
  location?: LocationFilter;
  sort?: SortOptions;
  pagination?: PaginationOptions;
}

export interface CollegeFilters {
  type?: CollegeType[];
  status?: CollegeStatus[];
  district?: string[];
  courses?: string[];
  fees?: {
    min?: number;
    max?: number;
  };
  establishedYear?: {
    min?: number;
    max?: number;
  };
  accreditation?: string[];
  ranking?: {
    agency?: string;
    maxRank?: number;
  };
}

export interface LocationFilter {
  coordinates?: {
    latitude: number;
    longitude: number;
    radius: number; // in kilometers
  };
  district?: string;
  state?: string;
  nearbyLandmarks?: string[];
}

export interface SortOptions {
  field: string;
  order: 'asc' | 'desc';
}

export interface PaginationOptions {
  page: number;
  limit: number;
}

// Bulk Import Interfaces
export interface BulkImportRequest {
  source: DataSource;
  data: College[] | any[];
  options?: {
    validateOnly?: boolean;
    skipDuplicates?: boolean;
    updateExisting?: boolean;
    batchSize?: number;
  };
}

export interface BulkImportResult {
  jobId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  totalRecords: number;
  processedRecords: number;
  successfulRecords: number;
  failedRecords: number;
  errors: ImportError[];
  startedAt: Date;
  completedAt?: Date;
}

export interface ImportError {
  recordIndex: number;
  field?: string;
  message: string;
  data?: any;
}

// Data Quality Interfaces
export interface QualityCheck {
  id: string;
  name: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  rule: QualityRule;
}

export interface QualityRule {
  type: 'required' | 'format' | 'range' | 'uniqueness' | 'consistency';
  field: string;
  condition: any;
  message: string;
}

export interface QualityReport {
  collegeId: string;
  overallScore: number;
  checks: QualityCheckResult[];
  generatedAt: Date;
}

export interface QualityCheckResult {
  checkId: string;
  passed: boolean;
  score: number;
  message?: string;
  suggestions?: string[];
}

// Analytics Interfaces
export interface CollegeAnalytics {
  totalColleges: number;
  collegesByType: Record<CollegeType, number>;
  collegesByDistrict: Record<string, number>;
  averageQualityScore: number;
  dataCompleteness: number;
  lastSyncStatus: SyncStatus;
  topRankedColleges: College[];
  recentlyAdded: College[];
}

export interface SyncStatus {
  lastSyncAt: Date;
  status: 'success' | 'partial' | 'failed';
  recordsSynced: number;
  errors: string[];
}

// Export Interfaces
export interface ExportRequest {
  format: 'csv' | 'excel' | 'json' | 'pdf';
  filters?: CollegeFilters;
  fields?: string[];
  template?: 'government_report' | 'academic_summary' | 'compliance_report';
}

export interface ExportResult {
  jobId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  downloadUrl?: string;
  expiresAt?: Date;
  createdAt: Date;
}

// API Response Interfaces
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  errors?: string[];
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  metadata?: {
    timestamp: Date;
    version: string;
    requestId: string;
  };
}

export interface CollegeSearchResponse extends ApiResponse<College[]> {
  facets?: {
    types: Record<CollegeType, number>;
    districts: Record<string, number>;
    courses: Record<string, number>;
  };
  suggestions?: string[];
}
