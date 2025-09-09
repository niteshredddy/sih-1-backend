import express from 'express';
import { AdminDashboardService } from '../services/adminDashboardService';
import { RealTimeSyncService } from '../services/realTimeSyncService';
import { ExportService } from '../services/exportService';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';
import { adminRateLimit } from '../middleware/rateLimiter';
import { asyncHandler } from '../middleware/errorHandler';
import Joi from 'joi';
import { Client } from '@elastic/elasticsearch';
import Redis from 'ioredis';

const router = express.Router();

// Initialize services
const elasticsearch = new Client({ 
  node: process.env.ELASTICSEARCH_URL || 'http://localhost:9200' 
});
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

const adminDashboardService = new AdminDashboardService(elasticsearch, redis);
const realTimeSyncService = new RealTimeSyncService(elasticsearch, redis);
const exportService = new ExportService(elasticsearch, redis);

// Validation schemas
const activityLogFiltersSchema = Joi.object({
  action: Joi.string().optional(),
  resource: Joi.string().optional(),
  userId: Joi.string().optional(),
  startDate: Joi.date().optional(),
  endDate: Joi.date().optional(),
  limit: Joi.number().integer().min(1).max(1000).default(100),
  offset: Joi.number().integer().min(0).default(0)
});

const bulkUpdateSchema = Joi.object({
  updates: Joi.array().items(
    Joi.object({
      id: Joi.string().required(),
      data: Joi.object().required()
    })
  ).required()
});

const bulkDeleteSchema = Joi.object({
  ids: Joi.array().items(Joi.string()).required()
});

const syncTriggerSchema = Joi.object({
  source: Joi.string().valid('jk_education', 'ugc', 'aicte', 'naac').required()
});

// Apply middleware
router.use(authenticate);
router.use(authorize(['admin']));
router.use(adminRateLimit);

/**
 * @swagger
 * /api/admin/dashboard/stats:
 *   get:
 *     summary: Get comprehensive dashboard statistics
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Dashboard statistics retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     totalColleges:
 *                       type: integer
 *                     collegesByType:
 *                       type: object
 *                     collegesByDistrict:
 *                       type: object
 *                     collegesByStatus:
 *                       type: object
 *                     recentlyAdded:
 *                       type: integer
 *                     pendingVerification:
 *                       type: integer
 *                     qualityScoreDistribution:
 *                       type: object
 *                     complianceStats:
 *                       type: object
 *                     syncStats:
 *                       type: object
 *                     systemHealth:
 *                       type: object
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/dashboard/stats', asyncHandler(async (req, res) => {
  const stats = await adminDashboardService.getDashboardStats();
  
  res.json({
    success: true,
    data: stats,
    timestamp: new Date().toISOString()
  });
}));

/**
 * @swagger
 * /api/admin/analytics:
 *   get:
 *     summary: Get analytics data
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: timeRange
 *         schema:
 *           type: string
 *           enum: [1d, 7d, 30d, 90d]
 *           default: 7d
 *         description: Time range for analytics
 *     responses:
 *       200:
 *         description: Analytics data retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     searchQueries:
 *                       type: object
 *                     userActivity:
 *                       type: object
 *                     dataQuality:
 *                       type: object
 *                     performance:
 *                       type: object
 */
router.get('/analytics', asyncHandler(async (req, res) => {
  const timeRange = req.query.timeRange as string || '7d';
  const analytics = await adminDashboardService.getAnalyticsData(timeRange);
  
  res.json({
    success: true,
    data: analytics,
    timestamp: new Date().toISOString()
  });
}));

/**
 * @swagger
 * /api/admin/activity-logs:
 *   get:
 *     summary: Get activity logs with filtering
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: action
 *         schema:
 *           type: string
 *         description: Filter by action type
 *       - in: query
 *         name: resource
 *         schema:
 *           type: string
 *         description: Filter by resource type
 *       - in: query
 *         name: userId
 *         schema:
 *           type: string
 *         description: Filter by user ID
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *         description: Start date for filtering
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *         description: End date for filtering
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 1000
 *           default: 100
 *         description: Number of logs to return
 *       - in: query
 *         name: offset
 *         schema:
 *           type: integer
 *           minimum: 0
 *           default: 0
 *         description: Number of logs to skip
 *     responses:
 *       200:
 *         description: Activity logs retrieved successfully
 */
router.get('/activity-logs', 
  validate({ query: activityLogFiltersSchema }),
  asyncHandler(async (req, res) => {
    const { action, resource, userId, startDate, endDate, limit, offset } = req.query;
    
    const filters: any = {};
    if (action) filters.action = action;
    if (resource) filters.resource = resource;
    if (userId) filters.userId = userId;
    if (startDate && endDate) {
      filters.dateRange = {
        start: new Date(startDate as string),
        end: new Date(endDate as string)
      };
    }

    const result = await adminDashboardService.getActivityLogs(
      Number(limit),
      Number(offset),
      filters
    );
    
    res.json({
      success: true,
      data: result.logs,
      pagination: {
        total: result.total,
        limit: Number(limit),
        offset: Number(offset),
        hasMore: result.total > Number(offset) + Number(limit)
      },
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * @swagger
 * /api/admin/colleges/bulk-update:
 *   post:
 *     summary: Bulk update colleges
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               updates:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                     data:
 *                       type: object
 *     responses:
 *       200:
 *         description: Bulk update completed
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 */
router.post('/colleges/bulk-update',
  validate({ body: bulkUpdateSchema }),
  asyncHandler(async (req, res) => {
    const { updates } = req.body;
    const result = await adminDashboardService.bulkUpdateColleges(updates);
    
    // Log activity
    await adminDashboardService.logActivity({
      action: 'bulk_update_colleges',
      resource: 'colleges',
      userId: (req as any).user.id,
      details: { 
        totalUpdates: updates.length,
        successful: result.successful,
        failed: result.failed
      },
      ipAddress: req.ip
    });
    
    res.json({
      success: true,
      data: result,
      message: `Bulk update completed: ${result.successful} successful, ${result.failed} failed`,
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * @swagger
 * /api/admin/colleges/bulk-delete:
 *   post:
 *     summary: Bulk delete colleges
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               ids:
 *                 type: array
 *                 items:
 *                   type: string
 *     responses:
 *       200:
 *         description: Bulk delete completed
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 */
router.post('/colleges/bulk-delete',
  validate({ body: bulkDeleteSchema }),
  asyncHandler(async (req, res) => {
    const { ids } = req.body;
    const result = await adminDashboardService.deleteColleges(ids);
    
    // Log activity
    await adminDashboardService.logActivity({
      action: 'bulk_delete_colleges',
      resource: 'colleges',
      userId: (req as any).user.id,
      details: { 
        totalDeletes: ids.length,
        successful: result.successful,
        failed: result.failed
      },
      ipAddress: req.ip
    });
    
    res.json({
      success: true,
      data: result,
      message: `Bulk delete completed: ${result.successful} successful, ${result.failed} failed`,
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * @swagger
 * /api/admin/sync/status:
 *   get:
 *     summary: Get synchronization status for all sources
 *     tags: [Admin, Sync]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Sync status retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 */
router.get('/sync/status', asyncHandler(async (req, res) => {
  const syncStatus = await realTimeSyncService.getSyncStatus();
  const dataFreshness = await realTimeSyncService.checkDataFreshness();
  
  res.json({
    success: true,
    data: {
      syncStatus,
      dataFreshness
    },
    timestamp: new Date().toISOString()
  });
}));

/**
 * @swagger
 * /api/admin/sync/trigger:
 *   post:
 *     summary: Manually trigger synchronization for a specific source
 *     tags: [Admin, Sync]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               source:
 *                 type: string
 *                 enum: [jk_education, ugc, aicte, naac]
 *     responses:
 *       200:
 *         description: Sync triggered successfully
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 */
router.post('/sync/trigger',
  validate({ body: syncTriggerSchema }),
  asyncHandler(async (req, res) => {
    const { source } = req.body;
    const result = await realTimeSyncService.triggerSync(source);
    
    // Log activity
    await adminDashboardService.logActivity({
      action: 'trigger_sync',
      resource: 'sync',
      userId: (req as any).user.id,
      details: { source },
      ipAddress: req.ip
    });
    
    res.json({
      success: true,
      data: result,
      message: `Synchronization triggered for ${source}`,
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * @swagger
 * /api/admin/sync/webhook-stats:
 *   get:
 *     summary: Get webhook statistics
 *     tags: [Admin, Sync]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: days
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 30
 *           default: 7
 *         description: Number of days to retrieve stats for
 *     responses:
 *       200:
 *         description: Webhook stats retrieved successfully
 */
router.get('/sync/webhook-stats', asyncHandler(async (req, res) => {
  const days = parseInt(req.query.days as string) || 7;
  const stats = await realTimeSyncService.getWebhookStats(days);
  
  res.json({
    success: true,
    data: stats,
    timestamp: new Date().toISOString()
  });
}));

/**
 * @swagger
 * /api/admin/exports:
 *   get:
 *     summary: Get list of export jobs
 *     tags: [Admin, Bulk Operations]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Export jobs retrieved successfully
 */
router.get('/exports', asyncHandler(async (req, res) => {
  // This would typically fetch from a database or Redis
  // For now, return a placeholder response
  res.json({
    success: true,
    data: {
      exports: [],
      message: 'Export job listing not yet implemented'
    },
    timestamp: new Date().toISOString()
  });
}));

/**
 * @swagger
 * /api/admin/system/health:
 *   get:
 *     summary: Get detailed system health information
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: System health information
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     elasticsearch:
 *                       type: object
 *                     redis:
 *                       type: object
 *                     api:
 *                       type: object
 *                     sync:
 *                       type: object
 */
router.get('/system/health', asyncHandler(async (req, res) => {
  const stats = await adminDashboardService.getDashboardStats();
  const syncStatus = await realTimeSyncService.getSyncStatus();
  
  const healthInfo = {
    elasticsearch: {
      status: stats.systemHealth.elasticsearch ? 'healthy' : 'unhealthy',
      lastCheck: new Date().toISOString()
    },
    redis: {
      status: stats.systemHealth.redis ? 'healthy' : 'unhealthy',
      lastCheck: new Date().toISOString()
    },
    api: {
      status: stats.systemHealth.apiStatus,
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      version: process.version
    },
    sync: {
      sources: Object.keys(syncStatus).length,
      lastSyncStatus: syncStatus
    }
  };
  
  res.json({
    success: true,
    data: healthInfo,
    timestamp: new Date().toISOString()
  });
}));

/**
 * @swagger
 * /api/admin/maintenance/cleanup:
 *   post:
 *     summary: Perform system maintenance and cleanup
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Maintenance completed successfully
 */
router.post('/maintenance/cleanup', asyncHandler(async (req, res) => {
  // Perform various cleanup tasks
  await Promise.all([
    realTimeSyncService.cleanupOldSyncData(30),
    exportService.cleanupExpiredExports()
  ]);
  
  // Log activity
  await adminDashboardService.logActivity({
    action: 'system_maintenance',
    resource: 'system',
    userId: (req as any).user.id,
    details: { type: 'cleanup' },
    ipAddress: req.ip
  });
  
  res.json({
    success: true,
    message: 'System maintenance completed successfully',
    timestamp: new Date().toISOString()
  });
}));

export default router;
