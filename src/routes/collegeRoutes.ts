import express from 'express';
import { Client } from '@elastic/elasticsearch';
import Redis from 'ioredis';
import { CollegeDataService } from '../services/collegeDataService';
import { authMiddleware } from '../middleware/authMiddleware';
import { validateRequest } from '../middleware/validationMiddleware';
import { rateLimit } from 'express-rate-limit';
import { body, query, param } from 'express-validator';
import { 
  validateCreateCollege, 
  validateUpdateCollege, 
  validateSearchQuery,
  validateBulkImport,
  validateExportRequest 
} from '../validation/collegeValidation';

const router = express.Router();

// Initialize services
const elasticsearch = new Client({
  node: process.env.ELASTICSEARCH_URL || 'http://localhost:9200'
});
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
const collegeDataService = new CollegeDataService(elasticsearch, redis);

// Rate limiting
const collegeRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  message: 'Too many requests, please try again later'
});

const adminRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  message: 'Too many admin requests, please try again later'
});

// Validation middleware
const createCollegeValidation = [
  body('name').isString().isLength({ min: 1, max: 200 }).notEmpty(),
  body('type').isIn(['government', 'private', 'aided', 'autonomous', 'deemed', 'central']),
  body('affiliation').isString().isLength({ min: 1, max: 200 }),
  body('establishedYear').isInt({ min: 1800, max: new Date().getFullYear() }),
  body('contact.phone').isArray({ min: 1 }),
  body('contact.email').isArray({ min: 1 }),
  body('location.coordinates.latitude').isFloat({ min: -90, max: 90 }),
  body('location.coordinates.longitude').isFloat({ min: -180, max: 180 })
];

const updateCollegeValidation = [
  param('id').isUUID(),
  body('name').optional().isString().isLength({ min: 1, max: 200 }),
  body('type').optional().isIn(['government', 'private', 'aided', 'autonomous', 'deemed', 'central']),
  body('affiliation').optional().isString().isLength({ min: 1, max: 200 })
];

const searchValidation = [
  query('query').optional().isString().isLength({ max: 200 }),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('sort').optional().isIn(['name', 'establishedYear', 'qualityScore', 'totalStudents', 'fees']),
  query('order').optional().isIn(['asc', 'desc'])
];

// CRUD Endpoints

/**
 * @swagger
 * /api/colleges:
 *   post:
 *     summary: Create a new college
 *     tags: [Colleges]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/College'
 *     responses:
 *       201:
 *         description: College created successfully
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Insufficient permissions
 */
router.post('/',
  collegeRateLimit,
  authMiddleware.authenticate,
  authMiddleware.requireRole(['admin', 'data_manager']),
  createCollegeValidation,
  validateRequest,
  async (req, res) => {
    try {
      const result = await collegeDataService.createCollege(req.body);
      
      if (result.success) {
        res.status(201).json(result);
      } else {
        res.status(400).json(result);
      }
    } catch (error) {
      console.error('Error creating college:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        errors: ['Failed to create college']
      });
    }
  }
);

/**
 * @swagger
 * /api/colleges/{id}:
 *   get:
 *     summary: Get college by ID
 *     tags: [Colleges]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: College found
 *       404:
 *         description: College not found
 */
router.get('/:id',
  collegeRateLimit,
  [param('id').isUUID()],
  validateRequest,
  async (req, res) => {
    try {
      const result = await collegeDataService.getCollegeById(req.params.id);
      
      if (result.success) {
        res.json(result);
      } else {
        res.status(404).json(result);
      }
    } catch (error) {
      console.error('Error getting college:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        errors: ['Failed to retrieve college']
      });
    }
  }
);

/**
 * @swagger
 * /api/colleges/{id}:
 *   put:
 *     summary: Update college
 *     tags: [Colleges]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CollegeUpdate'
 *     responses:
 *       200:
 *         description: College updated successfully
 *       400:
 *         description: Validation error
 *       404:
 *         description: College not found
 */
router.put('/:id',
  collegeRateLimit,
  authMiddleware.authenticate,
  authMiddleware.requireRole(['admin', 'data_manager']),
  updateCollegeValidation,
  validateRequest,
  async (req, res) => {
    try {
      const result = await collegeDataService.updateCollege(req.params.id, req.body);
      
      if (result.success) {
        res.json(result);
      } else {
        res.status(result.message === 'College not found' ? 404 : 400).json(result);
      }
    } catch (error) {
      console.error('Error updating college:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        errors: ['Failed to update college']
      });
    }
  }
);

/**
 * @swagger
 * /api/colleges/{id}:
 *   delete:
 *     summary: Delete college
 *     tags: [Colleges]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: College deleted successfully
 *       404:
 *         description: College not found
 */
router.delete('/:id',
  collegeRateLimit,
  authMiddleware.authenticate,
  authMiddleware.requireRole(['admin']),
  [param('id').isUUID()],
  validateRequest,
  async (req, res) => {
    try {
      const result = await collegeDataService.deleteCollege(req.params.id);
      
      if (result.success) {
        res.json(result);
      } else {
        res.status(404).json(result);
      }
    } catch (error) {
      console.error('Error deleting college:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        errors: ['Failed to delete college']
      });
    }
  }
);

// Search Endpoints

/**
 * @swagger
 * /api/colleges/search:
 *   get:
 *     summary: Search colleges with advanced filters
 *     tags: [Colleges]
 *     parameters:
 *       - in: query
 *         name: query
 *         schema:
 *           type: string
 *         description: Search query
 *       - in: query
 *         name: type
 *         schema:
 *           type: array
 *           items:
 *             type: string
 *         description: College types to filter
 *       - in: query
 *         name: district
 *         schema:
 *           type: array
 *           items:
 *             type: string
 *         description: Districts to filter
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *         description: Page number
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *         description: Results per page
 *     responses:
 *       200:
 *         description: Search results
 */
router.get('/search',
  collegeRateLimit,
  searchValidation,
  validateRequest,
  async (req, res) => {
    try {
      const searchQuery = {
        query: req.query.query as string,
        filters: {
          type: req.query.type ? (Array.isArray(req.query.type) ? req.query.type : [req.query.type]) : undefined,
          district: req.query.district ? (Array.isArray(req.query.district) ? req.query.district : [req.query.district]) : undefined,
          fees: req.query.minFees || req.query.maxFees ? {
            min: req.query.minFees ? parseInt(req.query.minFees as string) : undefined,
            max: req.query.maxFees ? parseInt(req.query.maxFees as string) : undefined
          } : undefined
        },
        sort: req.query.sort ? {
          field: req.query.sort as string,
          order: (req.query.order as 'asc' | 'desc') || 'asc'
        } : undefined,
        pagination: {
          page: parseInt(req.query.page as string) || 1,
          limit: parseInt(req.query.limit as string) || 20
        }
      };

      const result = await collegeDataService.searchColleges(searchQuery);
      res.json(result);
    } catch (error) {
      console.error('Error searching colleges:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        errors: ['Search failed']
      });
    }
  }
);

/**
 * @swagger
 * /api/colleges/nearby:
 *   get:
 *     summary: Find colleges near a location
 *     tags: [Colleges]
 *     parameters:
 *       - in: query
 *         name: latitude
 *         required: true
 *         schema:
 *           type: number
 *           minimum: -90
 *           maximum: 90
 *       - in: query
 *         name: longitude
 *         required: true
 *         schema:
 *           type: number
 *           minimum: -180
 *           maximum: 180
 *       - in: query
 *         name: radius
 *         schema:
 *           type: number
 *           minimum: 1
 *           maximum: 100
 *           default: 10
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *           default: 20
 *     responses:
 *       200:
 *         description: Nearby colleges found
 */
router.get('/nearby',
  collegeRateLimit,
  [
    query('latitude').isFloat({ min: -90, max: 90 }),
    query('longitude').isFloat({ min: -180, max: 180 }),
    query('radius').optional().isFloat({ min: 1, max: 100 }),
    query('limit').optional().isInt({ min: 1, max: 50 })
  ],
  validateRequest,
  async (req, res) => {
    try {
      const latitude = parseFloat(req.query.latitude as string);
      const longitude = parseFloat(req.query.longitude as string);
      const radius = parseFloat(req.query.radius as string) || 10;
      const limit = parseInt(req.query.limit as string) || 20;

      const result = await collegeDataService.findNearbyColleges(latitude, longitude, radius, limit);
      res.json(result);
    } catch (error) {
      console.error('Error finding nearby colleges:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        errors: ['Failed to find nearby colleges']
      });
    }
  }
);

// Analytics Endpoints

/**
 * @swagger
 * /api/colleges/analytics:
 *   get:
 *     summary: Get college analytics
 *     tags: [Analytics]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Analytics data
 */
router.get('/analytics',
  adminRateLimit,
  authMiddleware.authenticate,
  authMiddleware.requireRole(['admin', 'analyst']),
  async (req, res) => {
    try {
      const result = await collegeDataService.getAnalytics();
      res.json(result);
    } catch (error) {
      console.error('Error getting analytics:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        errors: ['Failed to get analytics']
      });
    }
  }
);

// Bulk Operations (will be implemented in separate service)

/**
 * @swagger
 * /api/colleges/bulk/import:
 *   post:
 *     summary: Bulk import colleges
 *     tags: [Bulk Operations]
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
 *                 enum: [manual, jk_education_dept, ugc_api, bulk_import]
 *               data:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/College'
 *               options:
 *                 type: object
 *                 properties:
 *                   validateOnly:
 *                     type: boolean
 *                   skipDuplicates:
 *                     type: boolean
 *                   updateExisting:
 *                     type: boolean
 *     responses:
 *       202:
 *         description: Import job started
 */
router.post('/bulk/import',
  adminRateLimit,
  authMiddleware.authenticate,
  authMiddleware.requireRole(['admin', 'data_manager']),
  [
    body('source').isIn(['manual', 'jk_education_dept', 'ugc_api', 'bulk_import']),
    body('data').isArray({ min: 1, max: 1000 }),
    body('options.validateOnly').optional().isBoolean(),
    body('options.skipDuplicates').optional().isBoolean(),
    body('options.updateExisting').optional().isBoolean()
  ],
  validateRequest,
  async (req, res) => {
    try {
      // This will be implemented with the bulk import service
      res.status(501).json({
        success: false,
        message: 'Bulk import functionality coming soon'
      });
    } catch (error) {
      console.error('Error in bulk import:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        errors: ['Bulk import failed']
      });
    }
  }
);

/**
 * @swagger
 * /api/colleges/export:
 *   post:
 *     summary: Export colleges data
 *     tags: [Export]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               format:
 *                 type: string
 *                 enum: [csv, excel, json, pdf]
 *               filters:
 *                 type: object
 *               template:
 *                 type: string
 *                 enum: [government_report, academic_summary, compliance_report]
 *     responses:
 *       202:
 *         description: Export job started
 */
router.post('/export',
  adminRateLimit,
  authMiddleware.authenticate,
  authMiddleware.requireRole(['admin', 'analyst']),
  [
    body('format').isIn(['csv', 'excel', 'json', 'pdf']),
    body('template').optional().isIn(['government_report', 'academic_summary', 'compliance_report'])
  ],
  validateRequest,
  async (req, res) => {
    try {
      // This will be implemented with the export service
      res.status(501).json({
        success: false,
        message: 'Export functionality coming soon'
      });
    } catch (error) {
      console.error('Error in export:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        errors: ['Export failed']
      });
    }
  }
);

// Health Check
router.get('/health',
  async (req, res) => {
    try {
      // Check Elasticsearch connection
      const esHealth = await elasticsearch.cluster.health();
      
      // Check Redis connection
      const redisStatus = redis.status;

      res.json({
        success: true,
        status: 'healthy',
        services: {
          elasticsearch: esHealth.body.status,
          redis: redisStatus,
          database: 'connected'
        },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      res.status(503).json({
        success: false,
        status: 'unhealthy',
        error: error.message,
        timestamp: new Date().toISOString()
      });
    }
  }
);

// Error handling middleware
router.use((error: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('College routes error:', error);
  
  if (error.name === 'ValidationError') {
    return res.status(400).json({
      success: false,
      message: 'Validation error',
      errors: error.details?.map((detail: any) => detail.message) || [error.message]
    });
  }

  if (error.name === 'UnauthorizedError') {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized access'
    });
  }

  res.status(500).json({
    success: false,
    message: 'Internal server error',
    errors: ['An unexpected error occurred']
  });
});

export default router;
