import { Client } from '@elastic/elasticsearch';
import Redis from 'ioredis';
import cron from 'node-cron';
import axios from 'axios';
import { BulkImportService } from './bulkImportService';
import { CollegeDataService } from './collegeDataService';
import { DataSource, SyncStatus } from '../types/college';

export class RealTimeSyncService {
  private elasticsearch: Client;
  private redis: Redis;
  private bulkImportService: BulkImportService;
  private collegeDataService: CollegeDataService;
  private syncJobs: Map<string, cron.ScheduledTask> = new Map();

  constructor(elasticsearch: Client, redis: Redis) {
    this.elasticsearch = elasticsearch;
    this.redis = redis;
    this.bulkImportService = new BulkImportService(elasticsearch, redis);
    this.collegeDataService = new CollegeDataService(elasticsearch, redis);
    this.initializeSyncJobs();
  }

  // Initialize scheduled sync jobs
  private initializeSyncJobs(): void {
    // J&K Education Department - Daily sync at 2 AM
    const jkSyncJob = cron.schedule('0 2 * * *', async () => {
      await this.performSync('jk_education', DataSource.JK_EDUCATION_DEPT);
    }, { scheduled: false });

    // UGC API - Weekly sync on Sundays at 3 AM
    const ugcSyncJob = cron.schedule('0 3 * * 0', async () => {
      await this.performSync('ugc', DataSource.UGC_API);
    }, { scheduled: false });

    // AICTE API - Weekly sync on Saturdays at 4 AM
    const aicteSyncJob = cron.schedule('0 4 * * 6', async () => {
      await this.performSync('aicte', DataSource.AICTE_API);
    }, { scheduled: false });

    // NAAC API - Monthly sync on 1st day at 5 AM
    const naacSyncJob = cron.schedule('0 5 1 * *', async () => {
      await this.performSync('naac', DataSource.NAAC_API);
    }, { scheduled: false });

    this.syncJobs.set('jk_education', jkSyncJob);
    this.syncJobs.set('ugc', ugcSyncJob);
    this.syncJobs.set('aicte', aicteSyncJob);
    this.syncJobs.set('naac', naacSyncJob);
  }

  // Start all sync jobs
  startSyncJobs(): void {
    this.syncJobs.forEach((job, name) => {
      job.start();
      console.log(`Started sync job: ${name}`);
    });
  }

  // Stop all sync jobs
  stopSyncJobs(): void {
    this.syncJobs.forEach((job, name) => {
      job.stop();
      console.log(`Stopped sync job: ${name}`);
    });
  }

  // Manual sync trigger
  async triggerSync(source: string): Promise<any> {
    try {
      const dataSource = this.mapStringToDataSource(source);
      return await this.performSync(source, dataSource);
    } catch (error) {
      console.error(`Error triggering sync for ${source}:`, error);
      throw error;
    }
  }

  // Perform sync operation
  private async performSync(sourceName: string, dataSource: DataSource): Promise<any> {
    const syncId = `sync_${sourceName}_${Date.now()}`;
    
    try {
      console.log(`Starting sync for ${sourceName}...`);
      
      // Update sync status
      await this.updateSyncStatus(sourceName, {
        lastSyncAt: new Date(),
        status: 'processing',
        recordsSynced: 0,
        errors: []
      });

      let result;
      
      switch (dataSource) {
        case DataSource.JK_EDUCATION_DEPT:
          result = await this.syncJKEducationData();
          break;
        case DataSource.UGC_API:
          result = await this.syncUGCData();
          break;
        case DataSource.AICTE_API:
          result = await this.syncAICTEData();
          break;
        case DataSource.NAAC_API:
          result = await this.syncNAACData();
          break;
        default:
          throw new Error(`Unsupported data source: ${dataSource}`);
      }

      // Update final sync status
      await this.updateSyncStatus(sourceName, {
        lastSyncAt: new Date(),
        status: result.failedRecords > 0 ? 'partial' : 'success',
        recordsSynced: result.successfulRecords,
        errors: result.errors.map((err: any) => err.message)
      });

      console.log(`Sync completed for ${sourceName}:`, {
        total: result.totalRecords,
        successful: result.successfulRecords,
        failed: result.failedRecords
      });

      return result;

    } catch (error) {
      console.error(`Sync failed for ${sourceName}:`, error);
      
      await this.updateSyncStatus(sourceName, {
        lastSyncAt: new Date(),
        status: 'failed',
        recordsSynced: 0,
        errors: [error.message]
      });

      throw error;
    }
  }

  // Sync J&K Education Department data
  private async syncJKEducationData(): Promise<any> {
    try {
      const apiUrl = process.env.JK_EDUCATION_API_URL || 'https://api.jkeducation.gov.in/colleges';
      const apiKey = process.env.JK_EDUCATION_API_KEY;

      if (!apiKey) {
        throw new Error('J&K Education API key not configured');
      }

      const response = await axios.get(apiUrl, {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'User-Agent': 'JK-Career-Portal/1.0'
        },
        timeout: 60000
      });

      if (!response.data || !response.data.colleges) {
        throw new Error('Invalid response format from J&K Education API');
      }

      return await this.bulkImportService.importColleges({
        source: DataSource.JK_EDUCATION_DEPT,
        data: response.data.colleges,
        options: {
          skipDuplicates: true,
          updateExisting: true,
          batchSize: 25
        }
      });

    } catch (error) {
      if (error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT') {
        // Fallback to mock data for development
        console.warn('J&K Education API unavailable, using mock data');
        return await this.syncMockJKData();
      }
      throw error;
    }
  }

  // Sync UGC data
  private async syncUGCData(): Promise<any> {
    try {
      const apiUrl = process.env.UGC_API_URL || 'https://api.ugc.ac.in/institutions';
      const apiKey = process.env.UGC_API_KEY;

      const response = await axios.get(apiUrl, {
        headers: {
          'Authorization': apiKey ? `Bearer ${apiKey}` : undefined,
          'Content-Type': 'application/json'
        },
        params: {
          state: 'Jammu and Kashmir',
          status: 'Active'
        },
        timeout: 60000
      });

      return await this.bulkImportService.importColleges({
        source: DataSource.UGC_API,
        data: response.data.institutions || [],
        options: {
          skipDuplicates: true,
          updateExisting: true,
          batchSize: 50
        }
      });

    } catch (error) {
      console.warn('UGC API unavailable, using mock data');
      return await this.syncMockUGCData();
    }
  }

  // Sync AICTE data
  private async syncAICTEData(): Promise<any> {
    try {
      const apiUrl = process.env.AICTE_API_URL || 'https://api.aicte-india.org/institutions';
      
      const response = await axios.get(apiUrl, {
        headers: {
          'Content-Type': 'application/json'
        },
        params: {
          state: 'JAMMU AND KASHMIR',
          approvalStatus: 'Approved'
        },
        timeout: 60000
      });

      return await this.bulkImportService.importColleges({
        source: DataSource.AICTE_API,
        data: response.data.institutions || [],
        options: {
          skipDuplicates: true,
          updateExisting: true,
          batchSize: 30
        }
      });

    } catch (error) {
      console.warn('AICTE API unavailable, using mock data');
      return await this.syncMockAICTEData();
    }
  }

  // Sync NAAC data
  private async syncNAACData(): Promise<any> {
    try {
      // NAAC doesn't have a public API, so we'll use web scraping or manual data
      const mockData = await this.getMockNAACData();

      return await this.bulkImportService.importColleges({
        source: DataSource.NAAC_API,
        data: mockData,
        options: {
          skipDuplicates: true,
          updateExisting: true,
          batchSize: 20
        }
      });

    } catch (error) {
      console.error('NAAC sync failed:', error);
      throw error;
    }
  }

  // Mock data methods for development/fallback
  private async syncMockJKData(): Promise<any> {
    const mockColleges = [
      {
        college_name: 'Government College for Women, Srinagar',
        type: 'Government',
        affiliation: 'University of Kashmir',
        established_year: 1950,
        district: 'Srinagar',
        state: 'Jammu and Kashmir',
        phone: '+91-194-2123456',
        email: 'gcw.srinagar@jk.gov.in',
        latitude: 34.0837,
        longitude: 74.7973,
        ugc_approved: 'yes',
        naac_grade: 'A'
      },
      {
        college_name: 'Government College, Jammu',
        type: 'Government',
        affiliation: 'University of Jammu',
        established_year: 1948,
        district: 'Jammu',
        state: 'Jammu and Kashmir',
        phone: '+91-191-2456789',
        email: 'gc.jammu@jk.gov.in',
        latitude: 32.7266,
        longitude: 74.8570,
        ugc_approved: 'yes',
        naac_grade: 'A+'
      }
    ];

    return await this.bulkImportService.importColleges({
      source: DataSource.JK_EDUCATION_DEPT,
      data: mockColleges,
      options: {
        skipDuplicates: true,
        updateExisting: true,
        batchSize: 10
      }
    });
  }

  private async syncMockUGCData(): Promise<any> {
    const mockInstitutions = [
      {
        instituteName: 'University of Kashmir',
        instituteType: 'Central',
        affiliatedTo: 'Self',
        yearOfEstablishment: 1948,
        status: 'Active',
        district: 'Srinagar',
        state: 'Jammu and Kashmir',
        ugcCode: 'UGC001JK'
      }
    ];

    return await this.bulkImportService.importColleges({
      source: DataSource.UGC_API,
      data: mockInstitutions,
      options: {
        skipDuplicates: true,
        updateExisting: true,
        batchSize: 10
      }
    });
  }

  private async syncMockAICTEData(): Promise<any> {
    const mockInstitutions = [
      {
        instituteName: 'National Institute of Technology Srinagar',
        instituteType: 'Government',
        affiliatingUniversity: 'NIT Srinagar',
        yearOfEstablishment: 1960,
        district: 'Srinagar',
        state: 'Jammu and Kashmir'
      }
    ];

    return await this.bulkImportService.importColleges({
      source: DataSource.AICTE_API,
      data: mockInstitutions,
      options: {
        skipDuplicates: true,
        updateExisting: true,
        batchSize: 10
      }
    });
  }

  private async getMockNAACData(): Promise<any[]> {
    return [
      {
        instituteName: 'Government College for Women, Srinagar',
        naacGrade: 'A',
        accreditationYear: 2020,
        validUntil: '2025-12-31'
      }
    ];
  }

  // Webhook handlers for real-time updates
  async handleJKEducationWebhook(data: any): Promise<void> {
    try {
      console.log('Received J&K Education webhook:', data);

      if (data.action === 'college_updated' || data.action === 'college_created') {
        const transformedData = await this.bulkImportService['transformRecord'](
          data.college, 
          DataSource.JK_EDUCATION_DEPT
        );

        if (data.action === 'college_updated' && data.college.id) {
          await this.collegeDataService.updateCollege(data.college.id, transformedData);
        } else {
          await this.collegeDataService.createCollege(transformedData);
        }
      } else if (data.action === 'college_deleted' && data.college.id) {
        await this.collegeDataService.deleteCollege(data.college.id);
      }

      // Update webhook stats
      await this.updateWebhookStats('jk_education', data.action);

    } catch (error) {
      console.error('Error handling J&K Education webhook:', error);
      throw error;
    }
  }

  async handleUGCWebhook(data: any): Promise<void> {
    try {
      console.log('Received UGC webhook:', data);

      // Similar webhook handling for UGC data
      if (data.action === 'institution_updated') {
        const transformedData = await this.bulkImportService['transformRecord'](
          data.institution, 
          DataSource.UGC_API
        );

        await this.collegeDataService.updateCollege(data.institution.id, transformedData);
      }

      await this.updateWebhookStats('ugc', data.action);

    } catch (error) {
      console.error('Error handling UGC webhook:', error);
      throw error;
    }
  }

  // Sync status management
  private async updateSyncStatus(source: string, status: SyncStatus): Promise<void> {
    await this.redis.setex(`sync_status:${source}`, 86400 * 7, JSON.stringify(status));
  }

  async getSyncStatus(source?: string): Promise<Record<string, SyncStatus>> {
    try {
      if (source) {
        const status = await this.redis.get(`sync_status:${source}`);
        return status ? { [source]: JSON.parse(status) } : {};
      }

      const sources = ['jk_education', 'ugc', 'aicte', 'naac'];
      const statuses: Record<string, SyncStatus> = {};

      for (const src of sources) {
        const status = await this.redis.get(`sync_status:${src}`);
        if (status) {
          statuses[src] = JSON.parse(status);
        }
      }

      return statuses;
    } catch (error) {
      console.error('Error getting sync status:', error);
      return {};
    }
  }

  // Webhook statistics
  private async updateWebhookStats(source: string, action: string): Promise<void> {
    const date = new Date().toISOString().split('T')[0];
    await this.redis.hincrby(`webhook_stats:${date}`, `${source}_${action}`, 1);
    await this.redis.expire(`webhook_stats:${date}`, 86400 * 30);
  }

  async getWebhookStats(days: number = 7): Promise<Record<string, any>> {
    try {
      const stats: Record<string, any> = {};
      const today = new Date();

      for (let i = 0; i < days; i++) {
        const date = new Date(today);
        date.setDate(date.getDate() - i);
        const dateStr = date.toISOString().split('T')[0];

        const dayStats = await this.redis.hgetall(`webhook_stats:${dateStr}`);
        if (Object.keys(dayStats).length > 0) {
          stats[dateStr] = dayStats;
        }
      }

      return stats;
    } catch (error) {
      console.error('Error getting webhook stats:', error);
      return {};
    }
  }

  // Data freshness monitoring
  async checkDataFreshness(): Promise<Record<string, any>> {
    try {
      const sources = ['jk_education', 'ugc', 'aicte', 'naac'];
      const freshness: Record<string, any> = {};

      for (const source of sources) {
        const status = await this.redis.get(`sync_status:${source}`);
        if (status) {
          const syncStatus: SyncStatus = JSON.parse(status);
          const hoursSinceSync = (Date.now() - new Date(syncStatus.lastSyncAt).getTime()) / (1000 * 60 * 60);
          
          freshness[source] = {
            lastSync: syncStatus.lastSyncAt,
            hoursSinceSync: Math.round(hoursSinceSync),
            status: syncStatus.status,
            isStale: hoursSinceSync > 48 // Consider stale after 48 hours
          };
        } else {
          freshness[source] = {
            lastSync: null,
            hoursSinceSync: null,
            status: 'never_synced',
            isStale: true
          };
        }
      }

      return freshness;
    } catch (error) {
      console.error('Error checking data freshness:', error);
      return {};
    }
  }

  // Helper methods
  private mapStringToDataSource(source: string): DataSource {
    const mapping: Record<string, DataSource> = {
      'jk_education': DataSource.JK_EDUCATION_DEPT,
      'ugc': DataSource.UGC_API,
      'aicte': DataSource.AICTE_API,
      'naac': DataSource.NAAC_API
    };

    const dataSource = mapping[source];
    if (!dataSource) {
      throw new Error(`Unknown data source: ${source}`);
    }

    return dataSource;
  }

  // Cleanup old sync data
  async cleanupOldSyncData(daysToKeep: number = 30): Promise<void> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

      // Clean up webhook stats
      for (let i = daysToKeep; i < 365; i++) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const dateStr = date.toISOString().split('T')[0];
        await this.redis.del(`webhook_stats:${dateStr}`);
      }

      console.log(`Cleaned up sync data older than ${daysToKeep} days`);
    } catch (error) {
      console.error('Error cleaning up old sync data:', error);
    }
  }
}
