import { Client } from '@elastic/elasticsearch';
import Redis from 'ioredis';
import { v4 as uuidv4 } from 'uuid';
import { 
  BulkImportRequest, 
  BulkImportResult, 
  ImportError, 
  College,
  DataSource,
  VerificationStatus
} from '../types/college';
import { validateCollege } from '../validation/collegeValidation';
import { CollegeDataService } from './collegeDataService';
import axios from 'axios';

export class BulkImportService {
  private elasticsearch: Client;
  private redis: Redis;
  private collegeDataService: CollegeDataService;

  constructor(elasticsearch: Client, redis: Redis) {
    this.elasticsearch = elasticsearch;
    this.redis = redis;
    this.collegeDataService = new CollegeDataService(elasticsearch, redis);
  }

  // Main bulk import method
  async importColleges(request: BulkImportRequest): Promise<BulkImportResult> {
    const jobId = uuidv4();
    const result: BulkImportResult = {
      jobId,
      status: 'pending',
      totalRecords: request.data.length,
      processedRecords: 0,
      successfulRecords: 0,
      failedRecords: 0,
      errors: [],
      startedAt: new Date()
    };

    try {
      // Store job status in Redis
      await this.updateJobStatus(jobId, result);

      // Start processing asynchronously
      this.processImportJob(jobId, request).catch(error => {
        console.error('Import job failed:', error);
      });

      return result;
    } catch (error) {
      console.error('Error starting import job:', error);
      result.status = 'failed';
      result.errors.push({
        recordIndex: -1,
        message: `Failed to start import job: ${error.message}`
      });
      return result;
    }
  }

  // Process import job asynchronously
  private async processImportJob(jobId: string, request: BulkImportRequest): Promise<void> {
    const batchSize = request.options?.batchSize || 50;
    let processedCount = 0;
    let successCount = 0;
    let failedCount = 0;
    const errors: ImportError[] = [];

    try {
      // Update status to processing
      await this.updateJobField(jobId, 'status', 'processing');

      // Process data in batches
      for (let i = 0; i < request.data.length; i += batchSize) {
        const batch = request.data.slice(i, i + batchSize);
        
        for (let j = 0; j < batch.length; j++) {
          const recordIndex = i + j;
          const rawRecord = batch[j];

          try {
            // Transform and validate record
            const college = await this.transformRecord(rawRecord, request.source);
            
            if (request.options?.validateOnly) {
              // Validation only mode
              const { error } = validateCollege(college);
              if (error) {
                errors.push({
                  recordIndex,
                  message: `Validation failed: ${error.details.map(d => d.message).join(', ')}`,
                  data: rawRecord
                });
                failedCount++;
              } else {
                successCount++;
              }
            } else {
              // Check for duplicates
              if (request.options?.skipDuplicates) {
                const existing = await this.findDuplicateCollege(college);
                if (existing) {
                  if (request.options?.updateExisting) {
                    await this.collegeDataService.updateCollege(existing.id, college);
                    successCount++;
                  } else {
                    errors.push({
                      recordIndex,
                      message: 'Duplicate college found and skipDuplicates is enabled',
                      data: rawRecord
                    });
                    failedCount++;
                  }
                  continue;
                }
              }

              // Create college
              const createResult = await this.collegeDataService.createCollege(college);
              if (createResult.success) {
                successCount++;
              } else {
                errors.push({
                  recordIndex,
                  message: `Failed to create college: ${createResult.errors?.join(', ')}`,
                  data: rawRecord
                });
                failedCount++;
              }
            }

            processedCount++;

            // Update progress every 10 records
            if (processedCount % 10 === 0) {
              await this.updateJobProgress(jobId, processedCount, successCount, failedCount, errors);
            }

          } catch (error) {
            errors.push({
              recordIndex,
              message: `Processing error: ${error.message}`,
              data: rawRecord
            });
            failedCount++;
            processedCount++;
          }
        }

        // Small delay between batches to prevent overwhelming the system
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      // Final update
      await this.completeJob(jobId, processedCount, successCount, failedCount, errors);

    } catch (error) {
      console.error('Import job processing failed:', error);
      await this.failJob(jobId, error.message);
    }
  }

  // Transform raw record to College format
  private async transformRecord(rawRecord: any, source: DataSource): Promise<Partial<College>> {
    switch (source) {
      case DataSource.JK_EDUCATION_DEPT:
        return this.transformJKEducationRecord(rawRecord);
      case DataSource.UGC_API:
        return this.transformUGCRecord(rawRecord);
      case DataSource.AICTE_API:
        return this.transformAICTERecord(rawRecord);
      case DataSource.BULK_IMPORT:
        return this.transformBulkImportRecord(rawRecord);
      default:
        return rawRecord;
    }
  }

  // Transform J&K Education Department data
  private transformJKEducationRecord(record: any): Partial<College> {
    return {
      name: record.college_name || record.name,
      shortName: record.short_name,
      type: this.mapCollegeType(record.type || record.college_type),
      affiliation: record.affiliation || record.affiliated_to,
      establishedYear: parseInt(record.established_year) || parseInt(record.year_established),
      status: 'active',
      contact: {
        address: {
          street: record.address || record.street_address,
          area: record.area || record.locality,
          city: record.city,
          district: record.district,
          state: record.state || 'Jammu and Kashmir',
          country: 'India',
          pincode: record.pincode || record.postal_code,
          landmark: record.landmark
        },
        phone: Array.isArray(record.phone) ? record.phone : [record.phone].filter(Boolean),
        email: Array.isArray(record.email) ? record.email : [record.email].filter(Boolean),
        website: record.website
      },
      location: {
        coordinates: {
          latitude: parseFloat(record.latitude) || 0,
          longitude: parseFloat(record.longitude) || 0
        },
        district: record.district,
        state: record.state || 'Jammu and Kashmir',
        pincode: record.pincode || record.postal_code
      },
      academics: {
        courses: this.transformCourses(record.courses || []),
        departments: this.transformDepartments(record.departments || []),
        accreditation: this.transformAccreditation(record.accreditation || []),
        rankings: this.transformRankings(record.rankings || []),
        admissionProcess: this.transformAdmissionProcess(record.admission || {})
      },
      infrastructure: this.transformInfrastructure(record.infrastructure || {}),
      statistics: this.transformStatistics(record.statistics || {}),
      fees: this.transformFees(record.fees || {}),
      governmentData: {
        aisheCode: record.aishe_code,
        ugcCode: record.ugc_code,
        naacGrade: record.naac_grade,
        nirf: parseInt(record.nirf_rank),
        jkBoseAffiliation: record.jkbose_code,
        lastInspectionDate: record.last_inspection ? new Date(record.last_inspection) : undefined,
        complianceStatus: {
          ugc: record.ugc_approved === true || record.ugc_approved === 'yes',
          aicte: record.aicte_approved === true || record.aicte_approved === 'yes',
          naac: record.naac_accredited === true || record.naac_accredited === 'yes',
          nba: record.nba_accredited === true || record.nba_accredited === 'yes',
          jkBose: record.jkbose_affiliated === true || record.jkbose_affiliated === 'yes',
          fireNoc: record.fire_noc === true || record.fire_noc === 'yes',
          environmentClearance: record.env_clearance === true || record.env_clearance === 'yes'
        }
      },
      metadata: {
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 1,
        dataSource: DataSource.JK_EDUCATION_DEPT,
        verificationStatus: VerificationStatus.PENDING,
        qualityScore: 0,
        tags: ['jk-import', ...(record.tags || [])]
      }
    };
  }

  // Transform UGC API data
  private transformUGCRecord(record: any): Partial<College> {
    return {
      name: record.instituteName,
      type: this.mapCollegeType(record.instituteType),
      affiliation: record.affiliatedTo,
      establishedYear: parseInt(record.yearOfEstablishment),
      status: record.status === 'Active' ? 'active' : 'inactive',
      contact: {
        address: {
          street: record.address,
          area: record.locality,
          city: record.city,
          district: record.district,
          state: record.state,
          country: 'India',
          pincode: record.pinCode
        },
        phone: [record.phoneNumber].filter(Boolean),
        email: [record.emailId].filter(Boolean),
        website: record.website
      },
      location: {
        coordinates: {
          latitude: parseFloat(record.latitude) || 0,
          longitude: parseFloat(record.longitude) || 0
        },
        district: record.district,
        state: record.state,
        pincode: record.pinCode
      },
      governmentData: {
        ugcCode: record.ugcCode,
        aisheCode: record.aisheCode,
        complianceStatus: {
          ugc: true,
          aicte: false,
          naac: false,
          nba: false,
          jkBose: false,
          fireNoc: false,
          environmentClearance: false
        }
      },
      metadata: {
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 1,
        dataSource: DataSource.UGC_API,
        verificationStatus: VerificationStatus.VERIFIED,
        qualityScore: 0,
        tags: ['ugc-import']
      }
    };
  }

  // Transform AICTE API data
  private transformAICTERecord(record: any): Partial<College> {
    return {
      name: record.instituteName,
      type: this.mapCollegeType(record.instituteType),
      affiliation: record.affiliatingUniversity,
      establishedYear: parseInt(record.yearOfEstablishment),
      status: 'active',
      contact: {
        address: {
          street: record.instituteAddress,
          area: '',
          city: record.city,
          district: record.district,
          state: record.state,
          country: 'India',
          pincode: record.pinCode
        },
        phone: [record.phoneNumber].filter(Boolean),
        email: [record.emailId].filter(Boolean),
        website: record.website
      },
      location: {
        coordinates: {
          latitude: 0,
          longitude: 0
        },
        district: record.district,
        state: record.state,
        pincode: record.pinCode
      },
      governmentData: {
        complianceStatus: {
          ugc: false,
          aicte: true,
          naac: false,
          nba: false,
          jkBose: false,
          fireNoc: false,
          environmentClearance: false
        }
      },
      metadata: {
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 1,
        dataSource: DataSource.AICTE_API,
        verificationStatus: VerificationStatus.VERIFIED,
        qualityScore: 0,
        tags: ['aicte-import']
      }
    };
  }

  // Transform bulk import data
  private transformBulkImportRecord(record: any): Partial<College> {
    // Assume bulk import data is already in the correct format
    return {
      ...record,
      metadata: {
        ...record.metadata,
        dataSource: DataSource.BULK_IMPORT,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    };
  }

  // Helper methods for transformation
  private mapCollegeType(type: string): any {
    const typeMap: { [key: string]: string } = {
      'Government': 'government',
      'Private': 'private',
      'Aided': 'aided',
      'Autonomous': 'autonomous',
      'Deemed': 'deemed',
      'Central': 'central',
      'govt': 'government',
      'pvt': 'private'
    };
    return typeMap[type] || 'private';
  }

  private transformCourses(courses: any[]): any[] {
    return courses.map((course, index) => ({
      id: course.id || `course_${index}`,
      name: course.name || course.courseName,
      code: course.code || course.courseCode,
      degree: course.degree || 'undergraduate',
      duration: parseInt(course.duration) || 4,
      seats: parseInt(course.seats) || 60,
      eligibility: Array.isArray(course.eligibility) ? course.eligibility : [course.eligibility].filter(Boolean),
      fees: parseFloat(course.fees) || 0,
      department: course.department || 'General',
      isActive: course.isActive !== false
    }));
  }

  private transformDepartments(departments: any[]): any[] {
    return departments.map((dept, index) => ({
      id: dept.id || `dept_${index}`,
      name: dept.name || dept.departmentName,
      code: dept.code || dept.deptCode,
      headOfDepartment: dept.hod || dept.headOfDepartment || 'TBD',
      facultyCount: parseInt(dept.facultyCount) || 0,
      establishedYear: parseInt(dept.establishedYear) || new Date().getFullYear(),
      courses: dept.courses || []
    }));
  }

  private transformAccreditation(accreditation: any[]): any[] {
    return accreditation.map(acc => ({
      body: acc.body || acc.accreditationBody,
      grade: acc.grade,
      validFrom: new Date(acc.validFrom),
      validUntil: new Date(acc.validUntil),
      certificateUrl: acc.certificateUrl
    }));
  }

  private transformRankings(rankings: any[]): any[] {
    return rankings.map(rank => ({
      agency: rank.agency,
      rank: parseInt(rank.rank),
      category: rank.category,
      year: parseInt(rank.year)
    }));
  }

  private transformAdmissionProcess(admission: any): any {
    return {
      applicationStartDate: new Date(admission.startDate || Date.now()),
      applicationEndDate: new Date(admission.endDate || Date.now() + 30 * 24 * 60 * 60 * 1000),
      entranceExams: admission.entranceExams || [],
      selectionCriteria: admission.selectionCriteria || ['Merit based'],
      reservationPolicy: admission.reservationPolicy || {
        general: 50,
        obc: 27,
        sc: 15,
        st: 7.5,
        ews: 10,
        pwd: 5
      },
      admissionHelpline: admission.helpline || []
    };
  }

  private transformInfrastructure(infrastructure: any): any {
    return {
      totalArea: parseFloat(infrastructure.totalArea) || 0,
      builtUpArea: parseFloat(infrastructure.builtUpArea) || 0,
      facilities: infrastructure.facilities || [],
      hostels: infrastructure.hostels || [],
      library: infrastructure.library || {
        name: 'Central Library',
        totalBooks: 0,
        digitalResources: 0,
        readingRoomCapacity: 0,
        workingHours: '9 AM - 5 PM',
        facilities: []
      },
      laboratories: infrastructure.laboratories || [],
      sportsComplex: infrastructure.sportsComplex
    };
  }

  private transformStatistics(statistics: any): any {
    return {
      totalStudents: parseInt(statistics.totalStudents) || 0,
      facultyCount: parseInt(statistics.facultyCount) || 0,
      studentFacultyRatio: parseFloat(statistics.studentFacultyRatio) || 0,
      placementRate: parseFloat(statistics.placementRate),
      averagePackage: parseFloat(statistics.averagePackage),
      highestPackage: parseFloat(statistics.highestPackage)
    };
  }

  private transformFees(fees: any): any {
    return {
      tuitionFee: {
        amount: parseFloat(fees.tuitionFee) || 0,
        currency: 'INR',
        frequency: 'annual'
      },
      hostelFee: fees.hostelFee ? {
        amount: parseFloat(fees.hostelFee),
        currency: 'INR',
        frequency: 'annual'
      } : undefined,
      otherFees: {
        amount: parseFloat(fees.otherFees) || 0,
        currency: 'INR',
        frequency: 'annual'
      },
      scholarships: fees.scholarships || []
    };
  }

  // Find duplicate colleges
  private async findDuplicateCollege(college: Partial<College>): Promise<College | null> {
    try {
      const response = await this.elasticsearch.search({
        index: 'colleges',
        body: {
          query: {
            bool: {
              should: [
                { match: { name: college.name } },
                { 
                  bool: {
                    must: [
                      { match: { 'contact.address.district': college.contact?.address.district } },
                      { match: { 'contact.address.city': college.contact?.address.city } },
                      { match: { type: college.type } }
                    ]
                  }
                }
              ],
              minimum_should_match: 1
            }
          },
          size: 1
        }
      });

      if (response.body.hits.total.value > 0) {
        return response.body.hits.hits[0]._source;
      }

      return null;
    } catch (error) {
      console.error('Error finding duplicate college:', error);
      return null;
    }
  }

  // Job status management
  private async updateJobStatus(jobId: string, result: BulkImportResult): Promise<void> {
    await this.redis.setex(`import_job:${jobId}`, 86400, JSON.stringify(result));
  }

  private async updateJobField(jobId: string, field: string, value: any): Promise<void> {
    const jobData = await this.getJobStatus(jobId);
    if (jobData) {
      jobData[field] = value;
      await this.updateJobStatus(jobId, jobData);
    }
  }

  private async updateJobProgress(
    jobId: string, 
    processed: number, 
    successful: number, 
    failed: number, 
    errors: ImportError[]
  ): Promise<void> {
    const jobData = await this.getJobStatus(jobId);
    if (jobData) {
      jobData.processedRecords = processed;
      jobData.successfulRecords = successful;
      jobData.failedRecords = failed;
      jobData.errors = errors.slice(-100); // Keep last 100 errors
      await this.updateJobStatus(jobId, jobData);
    }
  }

  private async completeJob(
    jobId: string, 
    processed: number, 
    successful: number, 
    failed: number, 
    errors: ImportError[]
  ): Promise<void> {
    const jobData = await this.getJobStatus(jobId);
    if (jobData) {
      jobData.status = 'completed';
      jobData.processedRecords = processed;
      jobData.successfulRecords = successful;
      jobData.failedRecords = failed;
      jobData.errors = errors;
      jobData.completedAt = new Date();
      await this.updateJobStatus(jobId, jobData);
    }
  }

  private async failJob(jobId: string, errorMessage: string): Promise<void> {
    const jobData = await this.getJobStatus(jobId);
    if (jobData) {
      jobData.status = 'failed';
      jobData.errors.push({
        recordIndex: -1,
        message: errorMessage
      });
      jobData.completedAt = new Date();
      await this.updateJobStatus(jobId, jobData);
    }
  }

  // Get job status
  async getJobStatus(jobId: string): Promise<BulkImportResult | null> {
    try {
      const data = await this.redis.get(`import_job:${jobId}`);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      console.error('Error getting job status:', error);
      return null;
    }
  }

  // Sync with external APIs
  async syncWithJKEducationAPI(): Promise<BulkImportResult> {
    try {
      // Mock API call - replace with actual J&K Education Department API
      const response = await axios.get(process.env.JK_EDUCATION_API_URL || 'https://api.jkeducation.gov.in/colleges', {
        headers: {
          'Authorization': `Bearer ${process.env.JK_EDUCATION_API_KEY}`,
          'Content-Type': 'application/json'
        },
        timeout: 30000
      });

      const importRequest: BulkImportRequest = {
        source: DataSource.JK_EDUCATION_DEPT,
        data: response.data.colleges || [],
        options: {
          skipDuplicates: true,
          updateExisting: true,
          batchSize: 25
        }
      };

      return await this.importColleges(importRequest);
    } catch (error) {
      console.error('Error syncing with J&K Education API:', error);
      throw new Error(`Sync failed: ${error.message}`);
    }
  }

  async syncWithUGCAPI(): Promise<BulkImportResult> {
    try {
      // Mock API call - replace with actual UGC API
      const response = await axios.get(process.env.UGC_API_URL || 'https://api.ugc.ac.in/institutions', {
        headers: {
          'Authorization': `Bearer ${process.env.UGC_API_KEY}`,
          'Content-Type': 'application/json'
        },
        timeout: 30000
      });

      const importRequest: BulkImportRequest = {
        source: DataSource.UGC_API,
        data: response.data.institutions || [],
        options: {
          skipDuplicates: true,
          updateExisting: true,
          batchSize: 50
        }
      };

      return await this.importColleges(importRequest);
    } catch (error) {
      console.error('Error syncing with UGC API:', error);
      throw new Error(`UGC sync failed: ${error.message}`);
    }
  }
}
