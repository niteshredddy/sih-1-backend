import { Client } from '@elastic/elasticsearch';
import Redis from 'ioredis';
import { v4 as uuidv4 } from 'uuid';
import * as XLSX from 'xlsx';
import PDFDocument from 'pdfkit';
import { createWriteStream, promises as fs } from 'fs';
import path from 'path';
import { 
  ExportRequest, 
  ExportResult, 
  College,
  CollegeFilters 
} from '../types/college';
import { CollegeDataService } from './collegeDataService';

export class ExportService {
  private elasticsearch: Client;
  private redis: Redis;
  private collegeDataService: CollegeDataService;
  private exportDir: string;

  constructor(elasticsearch: Client, redis: Redis) {
    this.elasticsearch = elasticsearch;
    this.redis = redis;
    this.collegeDataService = new CollegeDataService(elasticsearch, redis);
    this.exportDir = process.env.EXPORT_DIR || path.join(process.cwd(), 'exports');
    this.ensureExportDirectory();
  }

  private async ensureExportDirectory(): Promise<void> {
    try {
      await fs.mkdir(this.exportDir, { recursive: true });
    } catch (error) {
      console.error('Error creating export directory:', error);
    }
  }

  // Main export method
  async exportColleges(request: ExportRequest): Promise<ExportResult> {
    const jobId = uuidv4();
    const result: ExportResult = {
      jobId,
      status: 'pending',
      createdAt: new Date()
    };

    try {
      // Store job status
      await this.updateExportStatus(jobId, result);

      // Start export process asynchronously
      this.processExportJob(jobId, request).catch(error => {
        console.error('Export job failed:', error);
      });

      return result;
    } catch (error) {
      console.error('Error starting export job:', error);
      result.status = 'failed';
      return result;
    }
  }

  // Process export job asynchronously
  private async processExportJob(jobId: string, request: ExportRequest): Promise<void> {
    try {
      await this.updateExportField(jobId, 'status', 'processing');

      // Fetch data based on filters
      const colleges = await this.fetchCollegesForExport(request.filters);
      
      if (colleges.length === 0) {
        await this.updateExportField(jobId, 'status', 'failed');
        return;
      }

      // Generate export file
      const filePath = await this.generateExportFile(jobId, colleges, request);
      
      // Update job with download URL
      const downloadUrl = `/api/exports/download/${jobId}`;
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7); // 7 days expiry

      await this.updateExportStatus(jobId, {
        jobId,
        status: 'completed',
        downloadUrl,
        expiresAt,
        createdAt: new Date()
      });

      // Schedule cleanup
      setTimeout(() => {
        this.cleanupExportFile(filePath);
      }, 7 * 24 * 60 * 60 * 1000); // 7 days

    } catch (error) {
      console.error('Export processing failed:', error);
      await this.updateExportField(jobId, 'status', 'failed');
    }
  }

  // Fetch colleges for export
  private async fetchCollegesForExport(filters?: CollegeFilters): Promise<College[]> {
    try {
      const searchQuery = {
        filters,
        pagination: { page: 1, limit: 10000 } // Large limit for export
      };

      const result = await this.collegeDataService.searchColleges(searchQuery);
      return result.data || [];
    } catch (error) {
      console.error('Error fetching colleges for export:', error);
      return [];
    }
  }

  // Generate export file based on format
  private async generateExportFile(
    jobId: string, 
    colleges: College[], 
    request: ExportRequest
  ): Promise<string> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `colleges_export_${timestamp}.${request.format}`;
    const filePath = path.join(this.exportDir, filename);

    switch (request.format) {
      case 'csv':
        return await this.generateCSV(colleges, filePath, request);
      case 'excel':
        return await this.generateExcel(colleges, filePath, request);
      case 'json':
        return await this.generateJSON(colleges, filePath, request);
      case 'pdf':
        return await this.generatePDF(colleges, filePath, request);
      default:
        throw new Error(`Unsupported export format: ${request.format}`);
    }
  }

  // Generate CSV export
  private async generateCSV(
    colleges: College[], 
    filePath: string, 
    request: ExportRequest
  ): Promise<string> {
    const data = this.prepareDataForExport(colleges, request);
    const worksheet = XLSX.utils.json_to_sheet(data);
    const csv = XLSX.utils.sheet_to_csv(worksheet);
    
    await fs.writeFile(filePath, csv, 'utf8');
    return filePath;
  }

  // Generate Excel export
  private async generateExcel(
    colleges: College[], 
    filePath: string, 
    request: ExportRequest
  ): Promise<string> {
    const data = this.prepareDataForExport(colleges, request);
    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Colleges');
    
    // Add metadata sheet
    const metadata = [
      { Field: 'Export Date', Value: new Date().toISOString() },
      { Field: 'Total Records', Value: colleges.length },
      { Field: 'Template', Value: request.template || 'Standard' },
      { Field: 'Filters Applied', Value: JSON.stringify(request.filters || {}) }
    ];
    const metaSheet = XLSX.utils.json_to_sheet(metadata);
    XLSX.utils.book_append_sheet(workbook, metaSheet, 'Metadata');
    
    XLSX.writeFile(workbook, filePath);
    return filePath;
  }

  // Generate JSON export
  private async generateJSON(
    colleges: College[], 
    filePath: string, 
    request: ExportRequest
  ): Promise<string> {
    const exportData = {
      metadata: {
        exportDate: new Date().toISOString(),
        totalRecords: colleges.length,
        template: request.template || 'standard',
        filters: request.filters || {}
      },
      colleges: request.fields ? 
        colleges.map(college => this.selectFields(college, request.fields)) : 
        colleges
    };

    await fs.writeFile(filePath, JSON.stringify(exportData, null, 2), 'utf8');
    return filePath;
  }

  // Generate PDF export
  private async generatePDF(
    colleges: College[], 
    filePath: string, 
    request: ExportRequest
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 50 });
      const stream = createWriteStream(filePath);
      doc.pipe(stream);

      // Add header
      doc.fontSize(20).text('College Data Export Report', { align: 'center' });
      doc.moveDown();
      
      // Add metadata
      doc.fontSize(12);
      doc.text(`Export Date: ${new Date().toLocaleDateString()}`);
      doc.text(`Total Colleges: ${colleges.length}`);
      doc.text(`Template: ${request.template || 'Standard'}`);
      doc.moveDown();

      // Add college data based on template
      switch (request.template) {
        case 'government_report':
          this.addGovernmentReportContent(doc, colleges);
          break;
        case 'academic_summary':
          this.addAcademicSummaryContent(doc, colleges);
          break;
        case 'compliance_report':
          this.addComplianceReportContent(doc, colleges);
          break;
        default:
          this.addStandardReportContent(doc, colleges);
      }

      doc.end();

      stream.on('finish', () => resolve(filePath));
      stream.on('error', reject);
    });
  }

  // PDF content generators
  private addGovernmentReportContent(doc: PDFKit.PDFDocument, colleges: College[]): void {
    doc.fontSize(16).text('Government College Report', { underline: true });
    doc.moveDown();

    const govColleges = colleges.filter(c => c.type === 'government');
    const privateColleges = colleges.filter(c => c.type === 'private');
    const aidedColleges = colleges.filter(c => c.type === 'aided');

    doc.fontSize(12);
    doc.text(`Government Colleges: ${govColleges.length}`);
    doc.text(`Private Colleges: ${privateColleges.length}`);
    doc.text(`Aided Colleges: ${aidedColleges.length}`);
    doc.moveDown();

    // District-wise breakdown
    const districtBreakdown = this.getDistrictBreakdown(colleges);
    doc.text('District-wise Distribution:', { underline: true });
    Object.entries(districtBreakdown).forEach(([district, count]) => {
      doc.text(`${district}: ${count} colleges`);
    });
  }

  private addAcademicSummaryContent(doc: PDFKit.PDFDocument, colleges: College[]): void {
    doc.fontSize(16).text('Academic Summary Report', { underline: true });
    doc.moveDown();

    const totalStudents = colleges.reduce((sum, c) => sum + (c.statistics?.totalStudents || 0), 0);
    const totalFaculty = colleges.reduce((sum, c) => sum + (c.statistics?.facultyCount || 0), 0);
    const avgRatio = totalFaculty > 0 ? (totalStudents / totalFaculty).toFixed(2) : 'N/A';

    doc.fontSize(12);
    doc.text(`Total Students: ${totalStudents.toLocaleString()}`);
    doc.text(`Total Faculty: ${totalFaculty.toLocaleString()}`);
    doc.text(`Average Student-Faculty Ratio: ${avgRatio}`);
    doc.moveDown();

    // Top colleges by student count
    const topColleges = colleges
      .sort((a, b) => (b.statistics?.totalStudents || 0) - (a.statistics?.totalStudents || 0))
      .slice(0, 10);

    doc.text('Top 10 Colleges by Student Enrollment:', { underline: true });
    topColleges.forEach((college, index) => {
      doc.text(`${index + 1}. ${college.name} - ${college.statistics?.totalStudents || 0} students`);
    });
  }

  private addComplianceReportContent(doc: PDFKit.PDFDocument, colleges: College[]): void {
    doc.fontSize(16).text('Compliance Status Report', { underline: true });
    doc.moveDown();

    const ugcCompliant = colleges.filter(c => c.governmentData?.complianceStatus?.ugc).length;
    const aicteCompliant = colleges.filter(c => c.governmentData?.complianceStatus?.aicte).length;
    const naacAccredited = colleges.filter(c => c.governmentData?.complianceStatus?.naac).length;

    doc.fontSize(12);
    doc.text(`UGC Compliant: ${ugcCompliant}/${colleges.length} (${((ugcCompliant/colleges.length)*100).toFixed(1)}%)`);
    doc.text(`AICTE Compliant: ${aicteCompliant}/${colleges.length} (${((aicteCompliant/colleges.length)*100).toFixed(1)}%)`);
    doc.text(`NAAC Accredited: ${naacAccredited}/${colleges.length} (${((naacAccredited/colleges.length)*100).toFixed(1)}%)`);
    doc.moveDown();

    // Non-compliant colleges
    const nonCompliant = colleges.filter(c => 
      !c.governmentData?.complianceStatus?.ugc || 
      !c.governmentData?.complianceStatus?.aicte
    );

    if (nonCompliant.length > 0) {
      doc.text('Colleges Requiring Attention:', { underline: true });
      nonCompliant.slice(0, 20).forEach(college => {
        doc.text(`• ${college.name} (${college.location.district})`);
      });
    }
  }

  private addStandardReportContent(doc: PDFKit.PDFDocument, colleges: College[]): void {
    doc.fontSize(14).text('College Directory', { underline: true });
    doc.moveDown();

    colleges.slice(0, 50).forEach(college => { // Limit to first 50 for PDF
      doc.fontSize(12).text(college.name, { underline: true });
      doc.fontSize(10);
      doc.text(`Type: ${college.type}`);
      doc.text(`Location: ${college.location.district}, ${college.location.state}`);
      doc.text(`Established: ${college.establishedYear}`);
      doc.text(`Students: ${college.statistics?.totalStudents || 'N/A'}`);
      doc.moveDown(0.5);
    });

    if (colleges.length > 50) {
      doc.text(`... and ${colleges.length - 50} more colleges`);
    }
  }

  // Data preparation helpers
  private prepareDataForExport(colleges: College[], request: ExportRequest): any[] {
    return colleges.map(college => {
      const baseData = {
        'College Name': college.name,
        'Short Name': college.shortName || '',
        'Type': college.type,
        'Affiliation': college.affiliation,
        'Established Year': college.establishedYear,
        'Status': college.status,
        'District': college.location.district,
        'State': college.location.state,
        'Phone': college.contact.phone.join(', '),
        'Email': college.contact.email.join(', '),
        'Website': college.contact.website || '',
        'Total Students': college.statistics?.totalStudents || 0,
        'Faculty Count': college.statistics?.facultyCount || 0,
        'Student-Faculty Ratio': college.statistics?.studentFacultyRatio || 0,
        'UGC Approved': college.governmentData?.complianceStatus?.ugc ? 'Yes' : 'No',
        'NAAC Grade': college.governmentData?.naacGrade || '',
        'Quality Score': college.metadata.qualityScore
      };

      // Add template-specific fields
      if (request.template === 'government_report') {
        return {
          ...baseData,
          'AISHE Code': college.governmentData?.aisheCode || '',
          'UGC Code': college.governmentData?.ugcCode || '',
          'Last Inspection': college.governmentData?.lastInspectionDate || '',
          'Fire NOC': college.governmentData?.complianceStatus?.fireNoc ? 'Yes' : 'No'
        };
      }

      if (request.template === 'academic_summary') {
        return {
          ...baseData,
          'Total Courses': college.academics?.courses?.length || 0,
          'Departments': college.academics?.departments?.length || 0,
          'Placement Rate': college.statistics?.placementRate || 0,
          'Average Package': college.statistics?.averagePackage || 0
        };
      }

      return request.fields ? this.selectFields(baseData, request.fields) : baseData;
    });
  }

  private selectFields(data: any, fields: string[]): any {
    const selected: any = {};
    fields.forEach(field => {
      if (data.hasOwnProperty(field)) {
        selected[field] = data[field];
      }
    });
    return selected;
  }

  private getDistrictBreakdown(colleges: College[]): Record<string, number> {
    return colleges.reduce((acc, college) => {
      const district = college.location.district;
      acc[district] = (acc[district] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
  }

  // Job status management
  private async updateExportStatus(jobId: string, result: ExportResult): Promise<void> {
    await this.redis.setex(`export_job:${jobId}`, 86400 * 7, JSON.stringify(result));
  }

  private async updateExportField(jobId: string, field: string, value: any): Promise<void> {
    const jobData = await this.getExportStatus(jobId);
    if (jobData) {
      jobData[field] = value;
      await this.updateExportStatus(jobId, jobData);
    }
  }

  async getExportStatus(jobId: string): Promise<ExportResult | null> {
    try {
      const data = await this.redis.get(`export_job:${jobId}`);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      console.error('Error getting export status:', error);
      return null;
    }
  }

  // File management
  async getExportFile(jobId: string): Promise<string | null> {
    try {
      const status = await this.getExportStatus(jobId);
      if (!status || status.status !== 'completed') {
        return null;
      }

      // Find the file in export directory
      const files = await fs.readdir(this.exportDir);
      const exportFile = files.find(file => file.includes(jobId) || 
        file.includes(status.createdAt.toISOString().split('T')[0]));

      return exportFile ? path.join(this.exportDir, exportFile) : null;
    } catch (error) {
      console.error('Error getting export file:', error);
      return null;
    }
  }

  private async cleanupExportFile(filePath: string): Promise<void> {
    try {
      await fs.unlink(filePath);
      console.log(`Cleaned up export file: ${filePath}`);
    } catch (error) {
      console.error('Error cleaning up export file:', error);
    }
  }

  // Cleanup expired exports
  async cleanupExpiredExports(): Promise<void> {
    try {
      const keys = await this.redis.keys('export_job:*');
      const now = new Date();

      for (const key of keys) {
        const data = await this.redis.get(key);
        if (data) {
          const exportResult: ExportResult = JSON.parse(data);
          if (exportResult.expiresAt && new Date(exportResult.expiresAt) < now) {
            // Remove from Redis
            await this.redis.del(key);
            
            // Remove file if exists
            const filePath = await this.getExportFile(exportResult.jobId);
            if (filePath) {
              await this.cleanupExportFile(filePath);
            }
          }
        }
      }
    } catch (error) {
      console.error('Error cleaning up expired exports:', error);
    }
  }
}
