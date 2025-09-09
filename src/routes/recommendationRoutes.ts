import express from 'express';
import { RecommendationService } from '../services/recommendationService';
import { authMiddleware } from '../middleware/authMiddleware';
import { validateRequest } from '../middleware/validationMiddleware';
import { rateLimit } from 'express-rate-limit';
import Redis from 'ioredis';
import { body, query, param } from 'express-validator';

const router = express.Router();
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
const recommendationService = new RecommendationService(redis);

// Rate limiting for recommendation endpoints
const recommendationRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: 'Too many recommendation requests, please try again later'
});

// Validation schemas
const recommendationValidation = [
  body('algorithm').isIn(['collaborative', 'content', 'gemini', 'ensemble']).optional(),
  body('count').isInt({ min: 1, max: 50 }).optional(),
  body('filters').isObject().optional(),
  body('context').isObject().optional()
];

const interactionValidation = [
  body('courseId').isString().notEmpty(),
  body('interactionType').isIn(['view', 'click', 'apply', 'save', 'share']),
  body('metadata').isObject().optional()
];

const guidanceValidation = [
  body('message').isString().notEmpty().isLength({ min: 1, max: 1000 }),
  body('context').isObject().optional()
];

// Get personalized course recommendations
router.post('/recommendations',
  recommendationRateLimit,
  authMiddleware.authenticate,
  recommendationValidation,
  validateRequest,
  async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: 'User not authenticated' });
      }

      const request = {
        userId,
        algorithm: req.body.algorithm || 'ensemble',
        count: req.body.count || 10,
        filters: req.body.filters || {},
        context: req.body.context || {}
      };

      const recommendations = await recommendationService.generateRecommendations(request);
      
      res.json({
        success: true,
        data: recommendations,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error in recommendations endpoint:', error);
      res.status(500).json({ 
        error: 'Failed to generate recommendations',
        message: error.message 
      });
    }
  }
);

// Get conversational career guidance
router.post('/guidance',
  recommendationRateLimit,
  authMiddleware.authenticate,
  guidanceValidation,
  validateRequest,
  async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: 'User not authenticated' });
      }

      const { message, context } = req.body;
      
      const guidance = await recommendationService.generateCareerGuidance(
        userId,
        message,
        context
      );
      
      res.json({
        success: true,
        data: guidance,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error in guidance endpoint:', error);
      res.status(500).json({ 
        error: 'Failed to generate career guidance',
        message: error.message 
      });
    }
  }
);

// Track user interaction with recommendations
router.post('/interactions',
  authMiddleware.authenticate,
  interactionValidation,
  validateRequest,
  async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: 'User not authenticated' });
      }

      const { courseId, interactionType, metadata } = req.body;
      
      await recommendationService.trackInteraction(
        userId,
        courseId,
        interactionType,
        metadata
      );
      
      res.json({
        success: true,
        message: 'Interaction tracked successfully',
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error tracking interaction:', error);
      res.status(500).json({ 
        error: 'Failed to track interaction',
        message: error.message 
      });
    }
  }
);

// Get recommendation analytics
router.get('/analytics',
  authMiddleware.authenticate,
  authMiddleware.requireRole(['admin', 'analyst']),
  [
    query('userId').isString().optional(),
    query('timeframe').isIn(['daily', 'weekly', 'monthly']).optional()
  ],
  validateRequest,
  async (req, res) => {
    try {
      const { userId, timeframe } = req.query;
      
      const analytics = await recommendationService.getAnalytics(
        userId as string,
        timeframe as 'daily' | 'weekly' | 'monthly'
      );
      
      res.json({
        success: true,
        data: analytics,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error getting analytics:', error);
      res.status(500).json({ 
        error: 'Failed to get analytics',
        message: error.message 
      });
    }
  }
);

// Get user-specific analytics
router.get('/analytics/user',
  authMiddleware.authenticate,
  [
    query('timeframe').isIn(['daily', 'weekly', 'monthly']).optional()
  ],
  validateRequest,
  async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: 'User not authenticated' });
      }

      const { timeframe } = req.query;
      
      const analytics = await recommendationService.getAnalytics(
        userId,
        timeframe as 'daily' | 'weekly' | 'monthly'
      );
      
      res.json({
        success: true,
        data: analytics,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error getting user analytics:', error);
      res.status(500).json({ 
        error: 'Failed to get user analytics',
        message: error.message 
      });
    }
  }
);

// Get bias detection report (admin only)
router.get('/bias-report',
  authMiddleware.authenticate,
  authMiddleware.requireRole(['admin']),
  [
    query('startDate').isISO8601().toDate(),
    query('endDate').isISO8601().toDate()
  ],
  validateRequest,
  async (req, res) => {
    try {
      const { startDate, endDate } = req.query;
      
      const report = await recommendationService.getBiasReport({
        start: startDate as Date,
        end: endDate as Date
      });
      
      res.json({
        success: true,
        data: report,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error getting bias report:', error);
      res.status(500).json({ 
        error: 'Failed to get bias report',
        message: error.message 
      });
    }
  }
);

// Get cost optimization report (admin only)
router.get('/cost-report',
  authMiddleware.authenticate,
  authMiddleware.requireRole(['admin']),
  [
    query('startDate').isISO8601().toDate(),
    query('endDate').isISO8601().toDate()
  ],
  validateRequest,
  async (req, res) => {
    try {
      const { startDate, endDate } = req.query;
      
      const report = await recommendationService.getCostReport(
        startDate as Date,
        endDate as Date
      );
      
      res.json({
        success: true,
        data: report,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error getting cost report:', error);
      res.status(500).json({ 
        error: 'Failed to get cost report',
        message: error.message 
      });
    }
  }
);

// Get similar courses based on a specific course
router.get('/similar/:courseId',
  authMiddleware.authenticate,
  [
    param('courseId').isString().notEmpty(),
    query('count').isInt({ min: 1, max: 20 }).optional()
  ],
  validateRequest,
  async (req, res) => {
    try {
      const userId = req.user?.id;
      const { courseId } = req.params;
      const count = parseInt(req.query.count as string) || 5;

      if (!userId) {
        return res.status(401).json({ error: 'User not authenticated' });
      }

      const request = {
        userId,
        algorithm: 'content' as const,
        count,
        filters: { similarTo: courseId },
        context: { type: 'similar_courses', courseId }
      };

      const recommendations = await recommendationService.generateRecommendations(request);
      
      res.json({
        success: true,
        data: recommendations,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error getting similar courses:', error);
      res.status(500).json({ 
        error: 'Failed to get similar courses',
        message: error.message 
      });
    }
  }
);

// Get trending courses
router.get('/trending',
  authMiddleware.authenticate,
  [
    query('count').isInt({ min: 1, max: 50 }).optional(),
    query('category').isString().optional()
  ],
  validateRequest,
  async (req, res) => {
    try {
      const userId = req.user?.id;
      const count = parseInt(req.query.count as string) || 10;
      const category = req.query.category as string;

      if (!userId) {
        return res.status(401).json({ error: 'User not authenticated' });
      }

      const request = {
        userId,
        algorithm: 'collaborative' as const,
        count,
        filters: { trending: true, category },
        context: { type: 'trending' }
      };

      const recommendations = await recommendationService.generateRecommendations(request);
      
      res.json({
        success: true,
        data: recommendations,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error getting trending courses:', error);
      res.status(500).json({ 
        error: 'Failed to get trending courses',
        message: error.message 
      });
    }
  }
);

// Health check endpoint
router.get('/health',
  async (req, res) => {
    try {
      // Basic health check
      res.json({
        success: true,
        status: 'healthy',
        timestamp: Date.now(),
        services: {
          redis: 'connected',
          recommendation: 'operational'
        }
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        status: 'unhealthy',
        error: error.message,
        timestamp: Date.now()
      });
    }
  }
);

export default router;
