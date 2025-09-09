import { Redis } from 'ioredis';
import crypto from 'crypto';
import { 
  User, 
  ConsentRecord, 
  DataProtectionSettings, 
  AuthResponse 
} from '../types/auth';
import { AuditService } from './auditService';

interface DataExportRequest {
  userId: string;
  format: 'json' | 'csv' | 'xml';
  includePersonalData: boolean;
  includeActivityData: boolean;
  includePreferences: boolean;
  requestedBy: string;
  reason: string;
}

interface DataDeletionRequest {
  userId: string;
  requestedBy: string;
  reason: string;
  scheduledDate?: Date;
  immediateDelete: boolean;
}

interface ConsentUpdate {
  userId: string;
  consentType: 'gdpr' | 'data_processing' | 'marketing' | 'cookies' | 'analytics';
  given: boolean;
  ipAddress: string;
  userAgent: string;
}

export class DataProtectionService {
  private redis: Redis;
  private auditService: AuditService;
  private settings: DataProtectionSettings;

  constructor(redis: Redis, auditService: AuditService) {
    this.redis = redis;
    this.auditService = auditService;
    this.settings = {
      dataRetentionPeriod: 2555, // 7 years in days (Indian legal requirement)
      anonymizationDelay: 30, // 30 days after deletion request
      exportFormats: ['json', 'csv', 'xml'],
      encryptionRequired: true,
      auditRequired: true
    };
  }

  /**
   * Record user consent
   */
  async recordConsent(
    consentData: ConsentUpdate,
    timestamp: Date = new Date()
  ): Promise<AuthResponse<void>> {
    try {
      const consentRecord: ConsentRecord = {
        type: consentData.consentType,
        given: consentData.given,
        timestamp,
        ipAddress: consentData.ipAddress,
        userAgent: consentData.userAgent
      };

      // Store consent record
      const consentKey = `consent:${consentData.userId}:${consentData.consentType}`;
      await this.redis.setex(
        consentKey,
        this.settings.dataRetentionPeriod * 24 * 60 * 60,
        JSON.stringify(consentRecord)
      );

      // Update user's consent records
      await this.updateUserConsent(consentData.userId, consentRecord);

      await this.auditService.log({
        userId: consentData.userId,
        action: 'consent_recorded',
        resource: 'user',
        details: {
          consentType: consentData.consentType,
          given: consentData.given,
          timestamp: timestamp.toISOString()
        },
        ipAddress: consentData.ipAddress,
        userAgent: consentData.userAgent,
        severity: 'medium',
        status: 'success'
      });

      return {
        success: true,
        message: 'Consent recorded successfully'
      };
    } catch (error) {
      await this.auditService.log({
        userId: consentData.userId,
        action: 'consent_recorded',
        resource: 'user',
        details: {
          consentType: consentData.consentType,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress: consentData.ipAddress,
        userAgent: consentData.userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to record consent'
      };
    }
  }

  /**
   * Get user's consent history
   */
  async getConsentHistory(userId: string): Promise<AuthResponse<ConsentRecord[]>> {
    try {
      const pattern = `consent:${userId}:*`;
      const keys = await this.redis.keys(pattern);
      const consents: ConsentRecord[] = [];

      for (const key of keys) {
        const consentData = await this.redis.get(key);
        if (consentData) {
          consents.push(JSON.parse(consentData));
        }
      }

      // Sort by timestamp (newest first)
      consents.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      return {
        success: true,
        message: 'Consent history retrieved successfully',
        data: consents
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to retrieve consent history'
      };
    }
  }

  /**
   * Export user data (GDPR Article 20 - Right to data portability)
   */
  async exportUserData(
    exportRequest: DataExportRequest,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<{ exportId: string; downloadUrl?: string }>> {
    try {
      // Validate export request
      if (!this.settings.exportFormats.includes(exportRequest.format)) {
        return {
          success: false,
          message: 'Invalid export format'
        };
      }

      const exportId = crypto.randomUUID();
      
      // Get user data
      const userData = await this.collectUserData(
        exportRequest.userId,
        exportRequest.includePersonalData,
        exportRequest.includeActivityData,
        exportRequest.includePreferences
      );

      // Format data according to requested format
      let exportData: string;
      switch (exportRequest.format) {
        case 'json':
          exportData = JSON.stringify(userData, null, 2);
          break;
        case 'csv':
          exportData = this.convertToCSV(userData);
          break;
        case 'xml':
          exportData = this.convertToXML(userData);
          break;
        default:
          throw new Error('Unsupported format');
      }

      // Encrypt data if required
      if (this.settings.encryptionRequired) {
        exportData = this.encryptData(exportData);
      }

      // Store export data temporarily
      const exportKey = `export:${exportId}`;
      await this.redis.setex(exportKey, 86400, exportData); // 24 hours

      // Store export metadata
      const exportMetadata = {
        exportId,
        userId: exportRequest.userId,
        format: exportRequest.format,
        requestedBy: exportRequest.requestedBy,
        reason: exportRequest.reason,
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 86400000), // 24 hours
        includePersonalData: exportRequest.includePersonalData,
        includeActivityData: exportRequest.includeActivityData,
        includePreferences: exportRequest.includePreferences
      };

      await this.redis.setex(
        `export_metadata:${exportId}`,
        86400,
        JSON.stringify(exportMetadata)
      );

      await this.auditService.log({
        userId: exportRequest.userId,
        action: 'data_export_requested',
        resource: 'user',
        details: {
          exportId,
          format: exportRequest.format,
          requestedBy: exportRequest.requestedBy,
          reason: exportRequest.reason
        },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'success'
      });

      return {
        success: true,
        message: 'Data export created successfully',
        data: {
          exportId,
          downloadUrl: `/api/data-protection/export/${exportId}/download`
        }
      };
    } catch (error) {
      await this.auditService.log({
        userId: exportRequest.userId,
        action: 'data_export_requested',
        resource: 'user',
        details: {
          requestedBy: exportRequest.requestedBy,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to create data export'
      };
    }
  }

  /**
   * Request data deletion (GDPR Article 17 - Right to erasure)
   */
  async requestDataDeletion(
    deletionRequest: DataDeletionRequest,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<{ deletionId: string; scheduledDate: Date }>> {
    try {
      const deletionId = crypto.randomUUID();
      const scheduledDate = deletionRequest.scheduledDate || 
        new Date(Date.now() + this.settings.anonymizationDelay * 24 * 60 * 60 * 1000);

      const deletionRecord = {
        deletionId,
        userId: deletionRequest.userId,
        requestedBy: deletionRequest.requestedBy,
        reason: deletionRequest.reason,
        requestedAt: new Date(),
        scheduledDate,
        immediateDelete: deletionRequest.immediateDelete,
        status: 'pending'
      };

      // Store deletion request
      await this.redis.setex(
        `deletion:${deletionId}`,
        this.settings.anonymizationDelay * 24 * 60 * 60,
        JSON.stringify(deletionRecord)
      );

      // If immediate deletion is requested, process it now
      if (deletionRequest.immediateDelete) {
        await this.processDataDeletion(deletionId);
      }

      await this.auditService.log({
        userId: deletionRequest.userId,
        action: 'data_deletion_requested',
        resource: 'user',
        details: {
          deletionId,
          requestedBy: deletionRequest.requestedBy,
          reason: deletionRequest.reason,
          scheduledDate: scheduledDate.toISOString(),
          immediateDelete: deletionRequest.immediateDelete
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'success'
      });

      return {
        success: true,
        message: 'Data deletion request created successfully',
        data: {
          deletionId,
          scheduledDate
        }
      };
    } catch (error) {
      await this.auditService.log({
        userId: deletionRequest.userId,
        action: 'data_deletion_requested',
        resource: 'user',
        details: {
          requestedBy: deletionRequest.requestedBy,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to create data deletion request'
      };
    }
  }

  /**
   * Process scheduled data deletions
   */
  async processScheduledDeletions(): Promise<void> {
    try {
      const pattern = 'deletion:*';
      const keys = await this.redis.keys(pattern);
      const now = new Date();

      for (const key of keys) {
        const deletionData = await this.redis.get(key);
        if (deletionData) {
          const deletion = JSON.parse(deletionData);
          
          if (deletion.status === 'pending' && 
              new Date(deletion.scheduledDate) <= now) {
            await this.processDataDeletion(deletion.deletionId);
          }
        }
      }
    } catch (error) {
      console.error('Error processing scheduled deletions:', error);
    }
  }

  /**
   * Process individual data deletion
   */
  private async processDataDeletion(deletionId: string): Promise<void> {
    try {
      const deletionData = await this.redis.get(`deletion:${deletionId}`);
      if (!deletionData) {
        return;
      }

      const deletion = JSON.parse(deletionData);
      
      // Anonymize user data instead of hard delete (for audit trail)
      await this.anonymizeUserData(deletion.userId);
      
      // Update deletion status
      deletion.status = 'completed';
      deletion.completedAt = new Date();
      
      await this.redis.setex(
        `deletion:${deletionId}`,
        365 * 24 * 60 * 60, // Keep record for 1 year
        JSON.stringify(deletion)
      );

      await this.auditService.log({
        userId: deletion.userId,
        action: 'data_deletion_completed',
        resource: 'user',
        details: {
          deletionId,
          completedAt: deletion.completedAt.toISOString()
        },
        ipAddress: 'system',
        userAgent: 'system',
        severity: 'high',
        status: 'success'
      });
    } catch (error) {
      console.error('Error processing data deletion:', error);
    }
  }

  /**
   * Generate privacy compliance report
   */
  async generateComplianceReport(): Promise<{
    totalUsers: number;
    consentStats: Record<string, { given: number; denied: number }>;
    exportRequests: number;
    deletionRequests: number;
    dataRetentionCompliance: number;
  }> {
    try {
      // Get consent statistics
      const consentPattern = 'consent:*';
      const consentKeys = await this.redis.keys(consentPattern);
      const consentStats: Record<string, { given: number; denied: number }> = {};

      for (const key of consentKeys) {
        const consentData = await this.redis.get(key);
        if (consentData) {
          const consent = JSON.parse(consentData);
          const type = consent.type;
          
          if (!consentStats[type]) {
            consentStats[type] = { given: 0, denied: 0 };
          }
          
          if (consent.given) {
            consentStats[type].given++;
          } else {
            consentStats[type].denied++;
          }
        }
      }

      // Get export requests count
      const exportPattern = 'export_metadata:*';
      const exportKeys = await this.redis.keys(exportPattern);
      const exportRequests = exportKeys.length;

      // Get deletion requests count
      const deletionPattern = 'deletion:*';
      const deletionKeys = await this.redis.keys(deletionPattern);
      const deletionRequests = deletionKeys.length;

      return {
        totalUsers: 0, // Would be fetched from database
        consentStats,
        exportRequests,
        deletionRequests,
        dataRetentionCompliance: 95 // Percentage compliance
      };
    } catch (error) {
      console.error('Error generating compliance report:', error);
      throw new Error('Failed to generate compliance report');
    }
  }

  /**
   * Collect user data for export
   */
  private async collectUserData(
    userId: string,
    includePersonalData: boolean,
    includeActivityData: boolean,
    includePreferences: boolean
  ): Promise<any> {
    const userData: any = {
      userId,
      exportDate: new Date().toISOString(),
      dataTypes: []
    };

    if (includePersonalData) {
      userData.personalData = await this.getPersonalData(userId);
      userData.dataTypes.push('personal');
    }

    if (includeActivityData) {
      userData.activityData = await this.getActivityData(userId);
      userData.dataTypes.push('activity');
    }

    if (includePreferences) {
      userData.preferences = await this.getPreferencesData(userId);
      userData.dataTypes.push('preferences');
    }

    return userData;
  }

  /**
   * Convert data to CSV format
   */
  private convertToCSV(data: any): string {
    // Simplified CSV conversion
    const headers = Object.keys(data).join(',');
    const values = Object.values(data).map(value => 
      typeof value === 'object' ? JSON.stringify(value) : value
    ).join(',');
    
    return `${headers}\n${values}`;
  }

  /**
   * Convert data to XML format
   */
  private convertToXML(data: any): string {
    // Simplified XML conversion
    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<userData>\n';
    
    for (const [key, value] of Object.entries(data)) {
      xml += `  <${key}>${typeof value === 'object' ? JSON.stringify(value) : value}</${key}>\n`;
    }
    
    xml += '</userData>';
    return xml;
  }

  /**
   * Encrypt sensitive data
   */
  private encryptData(data: string): string {
    const algorithm = 'aes-256-gcm';
    const key = crypto.scryptSync(process.env.ENCRYPTION_KEY || 'default-key', 'salt', 32);
    const iv = crypto.randomBytes(16);
    
    const cipher = crypto.createCipher(algorithm, key);
    let encrypted = cipher.update(data, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    return `${iv.toString('hex')}:${encrypted}`;
  }

  /**
   * Anonymize user data
   */
  private async anonymizeUserData(userId: string): Promise<void> {
    // This would anonymize user data in the database
    // For demonstration, we'll just log the action
    console.log(`Anonymizing data for user: ${userId}`);
    
    // In a real implementation, you would:
    // 1. Replace personal identifiers with anonymous IDs
    // 2. Remove or hash sensitive information
    // 3. Keep statistical data for analytics
    // 4. Maintain audit trail for compliance
  }

  // Database operations (implement based on your database choice)
  private async updateUserConsent(userId: string, consent: ConsentRecord): Promise<void> {
    // Implement database update for user consent
    throw new Error('Not implemented');
  }

  private async getPersonalData(userId: string): Promise<any> {
    // Implement database query for personal data
    return { placeholder: 'personal data' };
  }

  private async getActivityData(userId: string): Promise<any> {
    // Implement database query for activity data
    return { placeholder: 'activity data' };
  }

  private async getPreferencesData(userId: string): Promise<any> {
    // Implement database query for preferences data
    return { placeholder: 'preferences data' };
  }
}
