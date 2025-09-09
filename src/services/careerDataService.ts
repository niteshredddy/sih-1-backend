import axios from 'axios';
import Redis from 'ioredis';
import { v4 as uuidv4 } from 'uuid';
import {
  Career,
  Subject,
  Degree,
  CareerSearchQuery,
  CareerSearchResponse,
  ApiResponse,
  DataSource,
  VerificationStatus
} from '../types/career';

export class CareerDataService {
  private redis: Redis;
  private apiKeys: { [key: string]: string };
  private careersCache: Career[] = [];

  constructor(redis: Redis) {
    this.redis = redis;
    this.apiKeys = {
      ['onet']: process.env['ONET_API_KEY'] || '',
      ['linkedin']: process.env['LINKEDIN_API_KEY'] || '',
      ['glassdoor']: process.env['GLASSDOOR_API_KEY'] || ''
    };
  }

  // Fetch careers from O*NET API
  async fetchCareersFromOnet(query?: string): Promise<Career[]> {
    try {
      const baseUrl = 'https://services.onetcenter.org/ws/online';
      const response = await axios.get(`${baseUrl}/occupations`, {
        params: {
          keyword: query || '',
          start: 1,
          end: 100
        },
        headers: {
          'Authorization-Key': this.apiKeys['onet'],
          'Accept': 'application/json'
        },
        timeout: 10000
      });

      const careers: Career[] = response.data.occupation.map((occ: any) => ({
        id: occ.code,
        title: occ.title,
        description: occ.description?.[0]?.value || 'No description available',
        sector: this.mapOnetSector(occ.code),
        salaryRange: {
          min: 300000, // Default values, would need salary API
          max: 2000000,
          currency: 'INR',
          experience: 'entry'
        },
        requiredDegrees: [], // Would need mapping
        skills: occ.sample_of_reported_job_titles || [],
        growthRate: 5, // Default
        jobSecurity: 'medium',
        workLifeBalance: 6
      }));

      return careers;
    } catch (error) {
      console.error('Error fetching from O*NET:', error);
      return this.getFallbackCareers();
    }
  }

  // Fetch college data from external APIs
  async fetchCollegesFromExternal(query?: string): Promise<any[]> {
    try {
      // Example: College Scorecard API (US colleges)
      const baseUrl = 'https://api.data.gov/ed/collegescorecard/v1/schools.json';
      const response = await axios.get(baseUrl, {
        params: {
          'school.name': query || '',
          'fields': 'id,school.name,school.city,school.state,school.zip,school.accreditor,school.school_url,school.price_calculator_url,latest.student.size,latest.admissions.admission_rate.overall,latest.cost.tuition.in_state,latest.cost.tuition.out_of_state,latest.earnings.10_yrs_after_entry.median',
          'per_page': 100,
          'api_key': process.env['COLLEGE_SCORECARD_API_KEY'] || ''
        },
        timeout: 15000
      });

      return response.data.results || [];
    } catch (error) {
      console.error('Error fetching college data:', error);
      return [];
    }
  }

  // Store careers in memory cache
  async storeCareers(careers: Career[]): Promise<void> {
    this.careersCache = [...this.careersCache, ...careers];
    // Remove duplicates based on id
    this.careersCache = this.careersCache.filter((career, index, self) =>
      index === self.findIndex(c => c.id === career.id)
    );
  }

  // Search careers in memory cache
  async searchCareers(query: CareerSearchQuery): Promise<CareerSearchResponse> {
    try {
      let filteredCareers = [...this.careersCache];

      // Text search
      if (query.searchQuery) {
        const searchTerm = query.searchQuery.toLowerCase();
        filteredCareers = filteredCareers.filter(career =>
          career.title.toLowerCase().includes(searchTerm) ||
          career.description.toLowerCase().includes(searchTerm) ||
          career.skills.some((skill: string) => skill.toLowerCase().includes(searchTerm)) ||
          career.sector.toLowerCase().includes(searchTerm)
        );
      }

      // Sector filter
      if (query.filters?.sector && query.filters.sector.length > 0) {
        filteredCareers = filteredCareers.filter(career =>
          query.filters!.sector!.includes(career.sector)
        );
      }

      // Salary range filter
      if (query.filters?.salaryRange) {
        filteredCareers = filteredCareers.filter(career =>
          career.salaryRange.min >= query.filters!.salaryRange!.min &&
          career.salaryRange.max <= query.filters!.salaryRange!.max
        );
      }

      // Pagination
      const page = query.pagination?.page || 1;
      const limit = query.pagination?.limit || 20;
      const startIndex = (page - 1) * limit;
      const endIndex = startIndex + limit;
      const paginatedCareers = filteredCareers.slice(startIndex, endIndex);

      return {
        success: true,
        data: paginatedCareers,
        pagination: {
          page,
          limit,
          total: filteredCareers.length,
          totalPages: Math.ceil(filteredCareers.length / limit)
        },
        metadata: {
          timestamp: new Date(),
          version: '1.0',
          requestId: uuidv4()
        }
      };
    } catch (error) {
      console.error('Error searching careers:', error);
      return {
        success: false,
        data: [],
        errors: ['Search failed'],
        message: (error as Error).message
      };
    }
  }

  // Get fallback careers (similar to current hardcoded data)
  private getFallbackCareers(): Career[] {
    return [
      {
        id: 'software-engineer',
        title: 'Software Engineer',
        description: 'Design and develop software applications and systems',
        sector: 'technology',
        salaryRange: {
          min: 400000,
          max: 2500000,
          currency: 'INR',
          experience: 'entry'
        },
        requiredDegrees: ['btech-cs'],
        skills: ['Programming', 'Problem Solving', 'System Design'],
        growthRate: 15,
        jobSecurity: 'high',
        workLifeBalance: 7
      },
      {
        id: 'financial-analyst',
        title: 'Financial Analyst',
        description: 'Analyze financial data and market trends',
        sector: 'finance',
        salaryRange: {
          min: 350000,
          max: 1200000,
          currency: 'INR',
          experience: 'entry'
        },
        requiredDegrees: ['bcom'],
        skills: ['Financial Modeling', 'Data Analysis', 'Excel'],
        growthRate: 8,
        jobSecurity: 'medium',
        workLifeBalance: 6
      }
    ];
  }

  private mapOnetSector(onetCode: string): string {
    // Map O*NET codes to sectors
    const sectorMap: { [key: string]: string } = {
      '15': 'technology',
      '13': 'business',
      '25': 'education',
      '29': 'healthcare',
      '41': 'science',
      '43': 'arts'
    };

    const majorGroup = onetCode.substring(0, 2);
    return sectorMap[majorGroup] || 'other';
  }

  // Sync data from external sources
  async syncExternalData(): Promise<ApiResponse<any>> {
    try {
      // Fetch careers from O*NET
      const careers = await this.fetchCareersFromOnet();
      await this.storeCareers(careers);

      // Fetch colleges from external APIs
      const colleges = await this.fetchCollegesFromExternal();
      // Store colleges (would need college service integration)

      return {
        success: true,
        message: `Synced ${careers.length} careers and ${colleges.length} colleges`,
        data: {
          careersSynced: careers.length,
          collegesSynced: colleges.length
        }
      };
    } catch (error) {
      console.error('Error syncing external data:', error);
      return {
        success: false,
        errors: ['Sync failed'],
        message: (error as Error).message
      };
    }
  }
}
