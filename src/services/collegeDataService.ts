import { Client } from '@elastic/elasticsearch';
import Redis from 'ioredis';
import { v4 as uuidv4 } from 'uuid';
import { 
  College, 
  CollegeSearchQuery, 
  CollegeSearchResponse,
  BulkImportRequest,
  BulkImportResult,
  QualityCheck,
  QualityReport,
  CollegeAnalytics,
  ExportRequest,
  ExportResult,
  ApiResponse,
  DataSource,
  VerificationStatus
} from '../types/college';
import { validateCollege, validateCreateCollege, validateUpdateCollege } from '../validation/collegeValidation';

export class CollegeDataService {
  private elasticsearch: Client;
  private redis: Redis;
  private qualityChecks: QualityCheck[];

  constructor(elasticsearch: Client, redis: Redis) {
    this.elasticsearch = elasticsearch;
    this.redis = redis;
    this.initializeQualityChecks();
  }

  // CRUD Operations
  async createCollege(collegeData: Partial<College>): Promise<ApiResponse<College>> {
    try {
      // Validate input data
      const { error, value } = validateCreateCollege(collegeData);
      if (error) {
        return {
          success: false,
          errors: error.details.map(detail => detail.message)
        };
      }

      // Generate ID and metadata
      const college: College = {
        ...value,
        id: uuidv4(),
        metadata: {
          createdAt: new Date(),
          updatedAt: new Date(),
          version: 1,
          dataSource: value.metadata?.dataSource || DataSource.MANUAL,
          verificationStatus: VerificationStatus.PENDING,
          qualityScore: 0,
          tags: value.metadata?.tags || []
        }
      };

      // Calculate quality score
      const qualityReport = await this.performQualityCheck(college);
      college.metadata.qualityScore = qualityReport.overallScore;

      // Index in Elasticsearch
      await this.elasticsearch.index({
        index: 'colleges',
        id: college.id,
        body: college
      });

      // Cache in Redis
      await this.redis.setex(`college:${college.id}`, 3600, JSON.stringify(college));

      // Update analytics
      await this.updateAnalytics('create', college);

      return {
        success: true,
        data: college,
        message: 'College created successfully'
      };
    } catch (error) {
      console.error('Error creating college:', error);
      return {
        success: false,
        errors: ['Failed to create college'],
        message: error.message
      };
    }
  }

  async getCollegeById(id: string): Promise<ApiResponse<College>> {
    try {
      // Check cache first
      const cached = await this.redis.get(`college:${id}`);
      if (cached) {
        return {
          success: true,
          data: JSON.parse(cached)
        };
      }

      // Query Elasticsearch
      const response = await this.elasticsearch.get({
        index: 'colleges',
        id
      });

      if (!response.body.found) {
        return {
          success: false,
          message: 'College not found'
        };
      }

      const college = response.body._source as College;

      // Cache the result
      await this.redis.setex(`college:${id}`, 3600, JSON.stringify(college));

      return {
        success: true,
        data: college
      };
    } catch (error) {
      console.error('Error getting college:', error);
      return {
        success: false,
        errors: ['Failed to retrieve college'],
        message: error.message
      };
    }
  }

  async updateCollege(id: string, updateData: Partial<College>): Promise<ApiResponse<College>> {
    try {
      // Validate update data
      const { error, value } = validateUpdateCollege(updateData);
      if (error) {
        return {
          success: false,
          errors: error.details.map(detail => detail.message)
        };
      }

      // Get existing college
      const existingResponse = await this.getCollegeById(id);
      if (!existingResponse.success || !existingResponse.data) {
        return {
          success: false,
          message: 'College not found'
        };
      }

      const existingCollege = existingResponse.data;

      // Merge updates
      const updatedCollege: College = {
        ...existingCollege,
        ...value,
        id,
        metadata: {
          ...existingCollege.metadata,
          updatedAt: new Date(),
          version: existingCollege.metadata.version + 1
        }
      };

      // Recalculate quality score
      const qualityReport = await this.performQualityCheck(updatedCollege);
      updatedCollege.metadata.qualityScore = qualityReport.overallScore;

      // Update in Elasticsearch
      await this.elasticsearch.update({
        index: 'colleges',
        id,
        body: {
          doc: updatedCollege
        }
      });

      // Update cache
      await this.redis.setex(`college:${id}`, 3600, JSON.stringify(updatedCollege));

      // Store version history
      await this.storeVersionHistory(id, existingCollege, updatedCollege);

      // Update analytics
      await this.updateAnalytics('update', updatedCollege);

      return {
        success: true,
        data: updatedCollege,
        message: 'College updated successfully'
      };
    } catch (error) {
      console.error('Error updating college:', error);
      return {
        success: false,
        errors: ['Failed to update college'],
        message: error.message
      };
    }
  }

  async deleteCollege(id: string): Promise<ApiResponse<void>> {
    try {
      // Check if college exists
      const existingResponse = await this.getCollegeById(id);
      if (!existingResponse.success) {
        return {
          success: false,
          message: 'College not found'
        };
      }

      // Soft delete - update status instead of actual deletion
      const updateResponse = await this.updateCollege(id, {
        status: 'permanently_closed' as any,
        metadata: {
          ...existingResponse.data!.metadata,
          tags: [...existingResponse.data!.metadata.tags, 'deleted']
        }
      });

      if (!updateResponse.success) {
        return {
          success: false,
          message: 'Failed to delete college'
        };
      }

      // Remove from cache
      await this.redis.del(`college:${id}`);

      return {
        success: true,
        message: 'College deleted successfully'
      };
    } catch (error) {
      console.error('Error deleting college:', error);
      return {
        success: false,
        errors: ['Failed to delete college'],
        message: error.message
      };
    }
  }

  // Advanced Search with Elasticsearch
  async searchColleges(query: CollegeSearchQuery): Promise<CollegeSearchResponse> {
    try {
      const { query: searchQuery, filters, location, sort, pagination } = query;
      
      // Build Elasticsearch query
      const esQuery: any = {
        bool: {
          must: [],
          filter: [],
          should: []
        }
      };

      // Text search
      if (searchQuery) {
        esQuery.bool.must.push({
          multi_match: {
            query: searchQuery,
            fields: [
              'name^3',
              'shortName^2',
              'academics.courses.name^2',
              'academics.departments.name',
              'location.district',
              'contact.address.city'
            ],
            fuzziness: 'AUTO'
          }
        });
      }

      // Apply filters
      if (filters) {
        if (filters.type) {
          esQuery.bool.filter.push({ terms: { type: filters.type } });
        }
        if (filters.status) {
          esQuery.bool.filter.push({ terms: { status: filters.status } });
        }
        if (filters.district) {
          esQuery.bool.filter.push({ terms: { 'location.district': filters.district } });
        }
        if (filters.fees) {
          const feeRange: any = {};
          if (filters.fees.min !== undefined) feeRange.gte = filters.fees.min;
          if (filters.fees.max !== undefined) feeRange.lte = filters.fees.max;
          esQuery.bool.filter.push({ range: { 'fees.tuitionFee.amount': feeRange } });
        }
        if (filters.establishedYear) {
          const yearRange: any = {};
          if (filters.establishedYear.min) yearRange.gte = filters.establishedYear.min;
          if (filters.establishedYear.max) yearRange.lte = filters.establishedYear.max;
          esQuery.bool.filter.push({ range: { establishedYear: yearRange } });
        }
      }

      // Geospatial search
      if (location?.coordinates) {
        esQuery.bool.filter.push({
          geo_distance: {
            distance: `${location.coordinates.radius}km`,
            'location.coordinates': {
              lat: location.coordinates.latitude,
              lon: location.coordinates.longitude
            }
          }
        });
      }

      // Build sort
      const esSort: any[] = [];
      if (sort) {
        esSort.push({ [sort.field]: { order: sort.order } });
      } else {
        esSort.push({ _score: { order: 'desc' } });
        esSort.push({ 'metadata.qualityScore': { order: 'desc' } });
      }

      // Execute search
      const response = await this.elasticsearch.search({
        index: 'colleges',
        body: {
          query: esQuery,
          sort: esSort,
          from: ((pagination?.page || 1) - 1) * (pagination?.limit || 20),
          size: pagination?.limit || 20,
          aggs: {
            types: { terms: { field: 'type' } },
            districts: { terms: { field: 'location.district' } },
            courses: { 
              nested: { path: 'academics.courses' },
              aggs: {
                course_names: { terms: { field: 'academics.courses.name' } }
              }
            }
          }
        }
      });

      const colleges = response.body.hits.hits.map((hit: any) => hit._source);
      const total = response.body.hits.total.value;

      // Build facets
      const facets = {
        types: response.body.aggregations.types.buckets.reduce((acc: any, bucket: any) => {
          acc[bucket.key] = bucket.doc_count;
          return acc;
        }, {}),
        districts: response.body.aggregations.districts.buckets.reduce((acc: any, bucket: any) => {
          acc[bucket.key] = bucket.doc_count;
          return acc;
        }, {}),
        courses: response.body.aggregations.courses.course_names.buckets.reduce((acc: any, bucket: any) => {
          acc[bucket.key] = bucket.doc_count;
          return acc;
        }, {})
      };

      return {
        success: true,
        data: colleges,
        pagination: {
          page: pagination?.page || 1,
          limit: pagination?.limit || 20,
          total,
          totalPages: Math.ceil(total / (pagination?.limit || 20))
        },
        facets,
        metadata: {
          timestamp: new Date(),
          version: '1.0',
          requestId: uuidv4()
        }
      };
    } catch (error) {
      console.error('Error searching colleges:', error);
      return {
        success: false,
        data: [],
        errors: ['Search failed'],
        message: error.message
      };
    }
  }

  // Geospatial queries
  async findNearbyColleges(
    latitude: number,
    longitude: number,
    radius: number = 10,
    limit: number = 20
  ): Promise<ApiResponse<College[]>> {
    try {
      const response = await this.elasticsearch.search({
        index: 'colleges',
        body: {
          query: {
            bool: {
              filter: [
                {
                  geo_distance: {
                    distance: `${radius}km`,
                    'location.coordinates': {
                      lat: latitude,
                      lon: longitude
                    }
                  }
                }
              ]
            }
          },
          sort: [
            {
              _geo_distance: {
                'location.coordinates': {
                  lat: latitude,
                  lon: longitude
                },
                order: 'asc',
                unit: 'km'
              }
            }
          ],
          size: limit
        }
      });

      const colleges = response.body.hits.hits.map((hit: any) => ({
        ...hit._source,
        distance: hit.sort[0] // Distance in km
      }));

      return {
        success: true,
        data: colleges
      };
    } catch (error) {
      console.error('Error finding nearby colleges:', error);
      return {
        success: false,
        errors: ['Failed to find nearby colleges'],
        message: error.message
      };
    }
  }

  // Quality checks
  private async performQualityCheck(college: College): Promise<QualityReport> {
    const results = [];
    let totalScore = 0;

    for (const check of this.qualityChecks) {
      const result = await this.executeQualityCheck(college, check);
      results.push(result);
      totalScore += result.score;
    }

    const overallScore = Math.round(totalScore / this.qualityChecks.length);

    return {
      collegeId: college.id,
      overallScore,
      checks: results,
      generatedAt: new Date()
    };
  }

  private async executeQualityCheck(college: College, check: QualityCheck): Promise<any> {
    try {
      switch (check.rule.type) {
        case 'required':
          const value = this.getNestedValue(college, check.rule.field);
          const passed = value !== undefined && value !== null && value !== '';
          return {
            checkId: check.id,
            passed,
            score: passed ? 100 : 0,
            message: passed ? 'Field is present' : `Required field '${check.rule.field}' is missing`
          };

        case 'format':
          const fieldValue = this.getNestedValue(college, check.rule.field);
          const formatPassed = fieldValue && check.rule.condition.test(fieldValue);
          return {
            checkId: check.id,
            passed: formatPassed,
            score: formatPassed ? 100 : 0,
            message: formatPassed ? 'Format is valid' : `Invalid format for '${check.rule.field}'`
          };

        case 'range':
          const rangeValue = this.getNestedValue(college, check.rule.field);
          const { min, max } = check.rule.condition;
          const rangePassed = rangeValue >= min && rangeValue <= max;
          return {
            checkId: check.id,
            passed: rangePassed,
            score: rangePassed ? 100 : 0,
            message: rangePassed ? 'Value is within range' : `Value for '${check.rule.field}' is out of range`
          };

        default:
          return {
            checkId: check.id,
            passed: true,
            score: 100,
            message: 'Check not implemented'
          };
      }
    } catch (error) {
      return {
        checkId: check.id,
        passed: false,
        score: 0,
        message: `Error executing check: ${error.message}`
      };
    }
  }

  // Analytics
  async getAnalytics(): Promise<ApiResponse<CollegeAnalytics>> {
    try {
      const response = await this.elasticsearch.search({
        index: 'colleges',
        body: {
          size: 0,
          aggs: {
            total_colleges: { value_count: { field: 'id' } },
            colleges_by_type: { terms: { field: 'type' } },
            colleges_by_district: { terms: { field: 'location.district', size: 50 } },
            avg_quality_score: { avg: { field: 'metadata.qualityScore' } },
            top_ranked: {
              top_hits: {
                sort: [{ 'metadata.qualityScore': { order: 'desc' } }],
                size: 10
              }
            },
            recently_added: {
              top_hits: {
                sort: [{ 'metadata.createdAt': { order: 'desc' } }],
                size: 10
              }
            }
          }
        }
      });

      const aggs = response.body.aggregations;

      const analytics: CollegeAnalytics = {
        totalColleges: aggs.total_colleges.value,
        collegesByType: aggs.colleges_by_type.buckets.reduce((acc: any, bucket: any) => {
          acc[bucket.key] = bucket.doc_count;
          return acc;
        }, {}),
        collegesByDistrict: aggs.colleges_by_district.buckets.reduce((acc: any, bucket: any) => {
          acc[bucket.key] = bucket.doc_count;
          return acc;
        }, {}),
        averageQualityScore: Math.round(aggs.avg_quality_score.value || 0),
        dataCompleteness: await this.calculateDataCompleteness(),
        lastSyncStatus: await this.getLastSyncStatus(),
        topRankedColleges: aggs.top_ranked.hits.hits.map((hit: any) => hit._source),
        recentlyAdded: aggs.recently_added.hits.hits.map((hit: any) => hit._source)
      };

      return {
        success: true,
        data: analytics
      };
    } catch (error) {
      console.error('Error getting analytics:', error);
      return {
        success: false,
        errors: ['Failed to get analytics'],
        message: error.message
      };
    }
  }

  // Helper methods
  private getNestedValue(obj: any, path: string): any {
    return path.split('.').reduce((current, key) => current?.[key], obj);
  }

  private async storeVersionHistory(id: string, oldVersion: College, newVersion: College): Promise<void> {
    const historyKey = `college_history:${id}`;
    const historyEntry = {
      version: oldVersion.metadata.version,
      data: oldVersion,
      updatedAt: new Date(),
      changes: this.calculateChanges(oldVersion, newVersion)
    };

    await this.redis.lpush(historyKey, JSON.stringify(historyEntry));
    await this.redis.ltrim(historyKey, 0, 99); // Keep last 100 versions
    await this.redis.expire(historyKey, 86400 * 365); // 1 year
  }

  private calculateChanges(oldData: any, newData: any): string[] {
    const changes: string[] = [];
    // Simple change detection - in production, use a proper diff library
    Object.keys(newData).forEach(key => {
      if (JSON.stringify(oldData[key]) !== JSON.stringify(newData[key])) {
        changes.push(key);
      }
    });
    return changes;
  }

  private async updateAnalytics(operation: string, college: College): Promise<void> {
    const date = new Date().toISOString().split('T')[0];
    await this.redis.hincrby(`analytics:${date}`, operation, 1);
    await this.redis.hincrby(`analytics:${date}`, `${operation}_${college.type}`, 1);
    await this.redis.expire(`analytics:${date}`, 86400 * 30); // 30 days
  }

  private async calculateDataCompleteness(): Promise<number> {
    // Simplified calculation - in production, implement proper completeness metrics
    return 85; // Mock value
  }

  private async getLastSyncStatus(): Promise<any> {
    const syncStatus = await this.redis.get('last_sync_status');
    return syncStatus ? JSON.parse(syncStatus) : {
      lastSyncAt: new Date(),
      status: 'success',
      recordsSynced: 0,
      errors: []
    };
  }

  private initializeQualityChecks(): void {
    this.qualityChecks = [
      {
        id: 'required_name',
        name: 'College Name Required',
        description: 'College must have a name',
        severity: 'critical',
        rule: {
          type: 'required',
          field: 'name',
          condition: null,
          message: 'College name is required'
        }
      },
      {
        id: 'required_contact',
        name: 'Contact Information Required',
        description: 'College must have contact information',
        severity: 'high',
        rule: {
          type: 'required',
          field: 'contact.phone',
          condition: null,
          message: 'Contact phone is required'
        }
      },
      {
        id: 'valid_coordinates',
        name: 'Valid Coordinates',
        description: 'College must have valid geographical coordinates',
        severity: 'high',
        rule: {
          type: 'range',
          field: 'location.coordinates.latitude',
          condition: { min: -90, max: 90 },
          message: 'Invalid latitude coordinates'
        }
      }
    ];
  }
}
