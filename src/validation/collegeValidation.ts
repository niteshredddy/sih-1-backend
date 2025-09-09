import Joi from 'joi';
import { CollegeType, CollegeStatus, DegreeType, FacilityType, DataSource, VerificationStatus } from '../types/college';

// Base validation schemas
const coordinatesSchema = Joi.object({
  latitude: Joi.number().min(-90).max(90).required(),
  longitude: Joi.number().min(-180).max(180).required()
});

const addressSchema = Joi.object({
  street: Joi.string().min(1).max(200).required(),
  area: Joi.string().min(1).max(100).required(),
  city: Joi.string().min(1).max(100).required(),
  district: Joi.string().min(1).max(100).required(),
  state: Joi.string().min(1).max(100).required(),
  country: Joi.string().min(1).max(100).default('India'),
  pincode: Joi.string().pattern(/^[0-9]{6}$/).required(),
  landmark: Joi.string().max(200).optional()
});

const socialMediaSchema = Joi.object({
  facebook: Joi.string().uri().optional(),
  twitter: Joi.string().uri().optional(),
  instagram: Joi.string().uri().optional(),
  linkedin: Joi.string().uri().optional(),
  youtube: Joi.string().uri().optional()
});

const contactSchema = Joi.object({
  address: addressSchema.required(),
  phone: Joi.array().items(
    Joi.string().pattern(/^[+]?[0-9\s\-\(\)]{10,15}$/)
  ).min(1).required(),
  email: Joi.array().items(
    Joi.string().email()
  ).min(1).required(),
  website: Joi.string().uri().optional(),
  socialMedia: socialMediaSchema.optional()
});

const locationSchema = Joi.object({
  coordinates: coordinatesSchema.required(),
  district: Joi.string().min(1).max(100).required(),
  state: Joi.string().min(1).max(100).required(),
  pincode: Joi.string().pattern(/^[0-9]{6}$/).required(),
  nearbyLandmarks: Joi.array().items(Joi.string().max(100)).optional()
});

const courseSchema = Joi.object({
  id: Joi.string().required(),
  name: Joi.string().min(1).max(200).required(),
  code: Joi.string().min(1).max(20).required(),
  degree: Joi.string().valid(...Object.values(DegreeType)).required(),
  duration: Joi.number().min(0.5).max(10).required(),
  seats: Joi.number().min(0).max(10000).required(),
  eligibility: Joi.array().items(Joi.string().max(500)).min(1).required(),
  syllabus: Joi.string().max(5000).optional(),
  fees: Joi.number().min(0).required(),
  department: Joi.string().min(1).max(100).required(),
  isActive: Joi.boolean().required()
});

const departmentSchema = Joi.object({
  id: Joi.string().required(),
  name: Joi.string().min(1).max(200).required(),
  code: Joi.string().min(1).max(20).required(),
  headOfDepartment: Joi.string().min(1).max(100).required(),
  facultyCount: Joi.number().min(0).max(1000).required(),
  establishedYear: Joi.number().min(1800).max(new Date().getFullYear()).required(),
  courses: Joi.array().items(Joi.string()).required()
});

const accreditationSchema = Joi.object({
  body: Joi.string().min(1).max(100).required(),
  grade: Joi.string().min(1).max(10).required(),
  validFrom: Joi.date().required(),
  validUntil: Joi.date().greater(Joi.ref('validFrom')).required(),
  certificateUrl: Joi.string().uri().optional()
});

const rankingSchema = Joi.object({
  agency: Joi.string().min(1).max(100).required(),
  rank: Joi.number().min(1).max(10000).required(),
  category: Joi.string().min(1).max(100).required(),
  year: Joi.number().min(2000).max(new Date().getFullYear()).required()
});

const reservationPolicySchema = Joi.object({
  general: Joi.number().min(0).max(100).required(),
  obc: Joi.number().min(0).max(100).required(),
  sc: Joi.number().min(0).max(100).required(),
  st: Joi.number().min(0).max(100).required(),
  ews: Joi.number().min(0).max(100).required(),
  pwd: Joi.number().min(0).max(100).required(),
  kashmiriMigrant: Joi.number().min(0).max(100).optional()
}).custom((value, helpers) => {
  const total = value.general + value.obc + value.sc + value.st + value.ews + value.pwd + (value.kashmiriMigrant || 0);
  if (total > 100) {
    return helpers.error('reservation.total.exceeded');
  }
  return value;
});

const admissionProcessSchema = Joi.object({
  applicationStartDate: Joi.date().required(),
  applicationEndDate: Joi.date().greater(Joi.ref('applicationStartDate')).required(),
  entranceExams: Joi.array().items(Joi.string().max(100)).required(),
  selectionCriteria: Joi.array().items(Joi.string().max(200)).min(1).required(),
  reservationPolicy: reservationPolicySchema.required(),
  admissionHelpline: Joi.array().items(
    Joi.string().pattern(/^[+]?[0-9\s\-\(\)]{10,15}$/)
  ).min(1).required()
});

const academicsSchema = Joi.object({
  courses: Joi.array().items(courseSchema).min(1).required(),
  departments: Joi.array().items(departmentSchema).min(1).required(),
  accreditation: Joi.array().items(accreditationSchema).required(),
  rankings: Joi.array().items(rankingSchema).optional(),
  admissionProcess: admissionProcessSchema.required()
});

const facilitySchema = Joi.object({
  name: Joi.string().min(1).max(100).required(),
  type: Joi.string().valid(...Object.values(FacilityType)).required(),
  capacity: Joi.number().min(0).optional(),
  description: Joi.string().max(500).optional(),
  isAvailable: Joi.boolean().required()
});

const hostelInfoSchema = Joi.object({
  name: Joi.string().min(1).max(100).required(),
  type: Joi.string().valid('boys', 'girls', 'mixed').required(),
  capacity: Joi.number().min(0).max(10000).required(),
  fees: Joi.number().min(0).required(),
  facilities: Joi.array().items(Joi.string().max(100)).required(),
  isAvailable: Joi.boolean().required()
});

const libraryInfoSchema = Joi.object({
  name: Joi.string().min(1).max(100).required(),
  totalBooks: Joi.number().min(0).required(),
  digitalResources: Joi.number().min(0).required(),
  readingRoomCapacity: Joi.number().min(0).required(),
  workingHours: Joi.string().min(1).max(100).required(),
  facilities: Joi.array().items(Joi.string().max(100)).required()
});

const laboratorySchema = Joi.object({
  name: Joi.string().min(1).max(100).required(),
  department: Joi.string().min(1).max(100).required(),
  equipment: Joi.array().items(Joi.string().max(100)).required(),
  capacity: Joi.number().min(0).required(),
  isOperational: Joi.boolean().required()
});

const sportsComplexSchema = Joi.object({
  facilities: Joi.array().items(Joi.string().max(100)).required(),
  playgrounds: Joi.array().items(Joi.string().max(100)).required(),
  gymnasium: Joi.boolean().required(),
  swimmingPool: Joi.boolean().required()
});

const infrastructureSchema = Joi.object({
  totalArea: Joi.number().min(0).optional(),
  builtUpArea: Joi.number().min(0).optional(),
  facilities: Joi.array().items(facilitySchema).required(),
  hostels: Joi.array().items(hostelInfoSchema).required(),
  library: libraryInfoSchema.required(),
  laboratories: Joi.array().items(laboratorySchema).required(),
  sportsComplex: sportsComplexSchema.optional()
});

const statisticsSchema = Joi.object({
  totalStudents: Joi.number().min(0).max(100000).required(),
  facultyCount: Joi.number().min(0).max(10000).required(),
  studentFacultyRatio: Joi.number().min(0).max(1000).required(),
  placementRate: Joi.number().min(0).max(100).optional(),
  averagePackage: Joi.number().min(0).optional(),
  highestPackage: Joi.number().min(0).optional()
});

const feeBreakdownSchema = Joi.object({
  component: Joi.string().min(1).max(100).required(),
  amount: Joi.number().min(0).required(),
  mandatory: Joi.boolean().required()
});

const feeStructureSchema = Joi.object({
  amount: Joi.number().min(0).required(),
  currency: Joi.string().valid('INR', 'USD', 'EUR').default('INR'),
  frequency: Joi.string().valid('annual', 'semester', 'monthly').required(),
  breakdown: Joi.array().items(feeBreakdownSchema).optional()
});

const scholarshipSchema = Joi.object({
  name: Joi.string().min(1).max(200).required(),
  type: Joi.string().valid('merit', 'need', 'category', 'government').required(),
  amount: Joi.number().min(0).required(),
  eligibility: Joi.array().items(Joi.string().max(200)).min(1).required(),
  provider: Joi.string().min(1).max(100).required(),
  applicationDeadline: Joi.date().optional()
});

const feesSchema = Joi.object({
  tuitionFee: feeStructureSchema.required(),
  hostelFee: feeStructureSchema.optional(),
  otherFees: feeStructureSchema.required(),
  scholarships: Joi.array().items(scholarshipSchema).required()
});

const complianceStatusSchema = Joi.object({
  ugc: Joi.boolean().required(),
  aicte: Joi.boolean().required(),
  naac: Joi.boolean().required(),
  nba: Joi.boolean().required(),
  jkBose: Joi.boolean().required(),
  fireNoc: Joi.boolean().required(),
  environmentClearance: Joi.boolean().required(),
  lastAuditDate: Joi.date().optional()
});

const governmentDataSchema = Joi.object({
  aisheCode: Joi.string().alphanum().max(20).optional(),
  ugcCode: Joi.string().alphanum().max(20).optional(),
  naacGrade: Joi.string().valid('A++', 'A+', 'A', 'B++', 'B+', 'B', 'C', 'D').optional(),
  nirf: Joi.number().min(1).max(10000).optional(),
  jkBoseAffiliation: Joi.string().max(50).optional(),
  lastInspectionDate: Joi.date().optional(),
  complianceStatus: complianceStatusSchema.required()
});

const metadataSchema = Joi.object({
  createdAt: Joi.date().required(),
  updatedAt: Joi.date().required(),
  version: Joi.number().min(1).required(),
  dataSource: Joi.string().valid(...Object.values(DataSource)).required(),
  verificationStatus: Joi.string().valid(...Object.values(VerificationStatus)).required(),
  lastSyncAt: Joi.date().optional(),
  qualityScore: Joi.number().min(0).max(100).required(),
  tags: Joi.array().items(Joi.string().max(50)).required()
});

// Main college validation schema
export const collegeSchema = Joi.object({
  id: Joi.string().required(),
  name: Joi.string().min(1).max(200).required(),
  shortName: Joi.string().max(50).optional(),
  type: Joi.string().valid(...Object.values(CollegeType)).required(),
  affiliation: Joi.string().min(1).max(200).required(),
  establishedYear: Joi.number().min(1800).max(new Date().getFullYear()).required(),
  status: Joi.string().valid(...Object.values(CollegeStatus)).required(),
  contact: contactSchema.required(),
  location: locationSchema.required(),
  academics: academicsSchema.required(),
  infrastructure: infrastructureSchema.required(),
  statistics: statisticsSchema.required(),
  fees: feesSchema.required(),
  governmentData: governmentDataSchema.required(),
  metadata: metadataSchema.required()
});

// Validation schemas for different operations
export const createCollegeSchema = collegeSchema.fork(['id', 'metadata.createdAt', 'metadata.updatedAt'], (schema) => 
  schema.optional()
);

export const updateCollegeSchema = Joi.object({
  name: Joi.string().min(1).max(200).optional(),
  shortName: Joi.string().max(50).optional(),
  type: Joi.string().valid(...Object.values(CollegeType)).optional(),
  affiliation: Joi.string().min(1).max(200).optional(),
  establishedYear: Joi.number().min(1800).max(new Date().getFullYear()).optional(),
  status: Joi.string().valid(...Object.values(CollegeStatus)).optional(),
  contact: contactSchema.optional(),
  location: locationSchema.optional(),
  academics: academicsSchema.optional(),
  infrastructure: infrastructureSchema.optional(),
  statistics: statisticsSchema.optional(),
  fees: feesSchema.optional(),
  governmentData: governmentDataSchema.optional()
}).min(1);

// Search and filter validation schemas
export const searchQuerySchema = Joi.object({
  query: Joi.string().max(200).optional(),
  filters: Joi.object({
    type: Joi.array().items(Joi.string().valid(...Object.values(CollegeType))).optional(),
    status: Joi.array().items(Joi.string().valid(...Object.values(CollegeStatus))).optional(),
    district: Joi.array().items(Joi.string().max(100)).optional(),
    courses: Joi.array().items(Joi.string().max(100)).optional(),
    fees: Joi.object({
      min: Joi.number().min(0).optional(),
      max: Joi.number().min(0).optional()
    }).optional(),
    establishedYear: Joi.object({
      min: Joi.number().min(1800).optional(),
      max: Joi.number().max(new Date().getFullYear()).optional()
    }).optional(),
    accreditation: Joi.array().items(Joi.string().max(100)).optional(),
    ranking: Joi.object({
      agency: Joi.string().max(100).optional(),
      maxRank: Joi.number().min(1).optional()
    }).optional()
  }).optional(),
  location: Joi.object({
    coordinates: Joi.object({
      latitude: Joi.number().min(-90).max(90).required(),
      longitude: Joi.number().min(-180).max(180).required(),
      radius: Joi.number().min(0).max(1000).required()
    }).optional(),
    district: Joi.string().max(100).optional(),
    state: Joi.string().max(100).optional(),
    nearbyLandmarks: Joi.array().items(Joi.string().max(100)).optional()
  }).optional(),
  sort: Joi.object({
    field: Joi.string().valid('name', 'establishedYear', 'qualityScore', 'totalStudents', 'fees').required(),
    order: Joi.string().valid('asc', 'desc').required()
  }).optional(),
  pagination: Joi.object({
    page: Joi.number().min(1).default(1),
    limit: Joi.number().min(1).max(100).default(20)
  }).optional()
});

// Bulk import validation schema
export const bulkImportSchema = Joi.object({
  source: Joi.string().valid(...Object.values(DataSource)).required(),
  data: Joi.array().items(Joi.object()).min(1).max(1000).required(),
  options: Joi.object({
    validateOnly: Joi.boolean().default(false),
    skipDuplicates: Joi.boolean().default(true),
    updateExisting: Joi.boolean().default(false),
    batchSize: Joi.number().min(1).max(100).default(50)
  }).optional()
});

// Export validation schema
export const exportRequestSchema = Joi.object({
  format: Joi.string().valid('csv', 'excel', 'json', 'pdf').required(),
  filters: Joi.object({
    type: Joi.array().items(Joi.string().valid(...Object.values(CollegeType))).optional(),
    status: Joi.array().items(Joi.string().valid(...Object.values(CollegeStatus))).optional(),
    district: Joi.array().items(Joi.string().max(100)).optional(),
    courses: Joi.array().items(Joi.string().max(100)).optional(),
    fees: Joi.object({
      min: Joi.number().min(0).optional(),
      max: Joi.number().min(0).optional()
    }).optional(),
    establishedYear: Joi.object({
      min: Joi.number().min(1800).optional(),
      max: Joi.number().max(new Date().getFullYear()).optional()
    }).optional()
  }).optional(),
  fields: Joi.array().items(Joi.string().max(100)).optional(),
  template: Joi.string().valid('government_report', 'academic_summary', 'compliance_report').optional()
});

// Custom validation messages
export const validationMessages = {
  'reservation.total.exceeded': 'Total reservation percentage cannot exceed 100%',
  'string.pattern.base': 'Invalid format provided',
  'date.greater': 'End date must be after start date',
  'number.min': 'Value must be greater than or equal to {{#limit}}',
  'number.max': 'Value must be less than or equal to {{#limit}}',
  'array.min': 'At least {{#limit}} item(s) required',
  'any.required': 'This field is required',
  'string.email': 'Must be a valid email address',
  'string.uri': 'Must be a valid URL'
};

// Validation helper functions
export const validateCollege = (data: any) => {
  return collegeSchema.validate(data, { 
    abortEarly: false,
    messages: validationMessages 
  });
};

export const validateCreateCollege = (data: any) => {
  return createCollegeSchema.validate(data, { 
    abortEarly: false,
    messages: validationMessages 
  });
};

export const validateUpdateCollege = (data: any) => {
  return updateCollegeSchema.validate(data, { 
    abortEarly: false,
    messages: validationMessages 
  });
};

export const validateSearchQuery = (data: any) => {
  return searchQuerySchema.validate(data, { 
    abortEarly: false,
    messages: validationMessages 
  });
};

export const validateBulkImport = (data: any) => {
  return bulkImportSchema.validate(data, { 
    abortEarly: false,
    messages: validationMessages 
  });
};

export const validateExportRequest = (data: any) => {
  return exportRequestSchema.validate(data, { 
    abortEarly: false,
    messages: validationMessages 
  });
};
