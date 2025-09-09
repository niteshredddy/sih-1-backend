import { Router } from 'express';
import { AICareerCounselorService } from '../services/aiCareerCounselorService';
import { authMiddleware } from '../middleware/authMiddleware';
import { rateLimiter } from '../middleware/rateLimiter';
import { validation } from '../middleware/validation';
import { Redis } from 'ioredis';
import { CollegeDataService } from '../services/collegeDataService';
import { PerformanceAnalyticsService } from '../services/performanceAnalyticsService';
import { RateLimitService } from '../services/rateLimitService';

const router = Router();

// Initialize services
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
const collegeService = new CollegeDataService();
const analyticsService = new PerformanceAnalyticsService();
const rateLimitService = new RateLimitService(redis);
const aiCounselorService = new AICareerCounselorService(
  redis,
  collegeService,
  analyticsService,
  rateLimitService
);

/**
 * @swagger
 * /api/ai-counselor/session/start:
 *   post:
 *     summary: Start a new AI counseling session
 *     tags: [AI Counselor]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               language:
 *                 type: string
 *                 enum: [en, hi, ur, doi]
 *                 default: en
 *               userProfile:
 *                 type: object
 *                 properties:
 *                   name:
 *                     type: string
 *                   age:
 *                     type: number
 *                   location:
 *                     type: string
 *                   education:
 *                     type: string
 *     responses:
 *       201:
 *         description: Session started successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: true
 *                 session:
 *                   $ref: '#/components/schemas/ConversationSession'
 *       400:
 *         description: Invalid request data
 *       401:
 *         description: Unauthorized
 *       429:
 *         description: Rate limit exceeded
 */
router.post(
  '/session/start',
  authMiddleware,
  rateLimiter('session_start', 5, 60000),
  validation.validateSessionStart,
  async (req, res) => {
    try {
      const { language = 'en', userProfile } = req.body;
      const userId = req.user.id;

      const session = await aiCounselorService.startSession(
        userId,
        language,
        userProfile
      );

      res.status(201).json({
        success: true,
        session,
        message: 'AI counseling session started successfully'
      });
    } catch (error) {
      console.error('Error starting session:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to start AI counseling session',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
);

/**
 * @swagger
 * /api/ai-counselor/session/{sessionId}/message:
 *   post:
 *     summary: Send a message to the AI counselor
 *     tags: [AI Counselor]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: sessionId
 *         required: true
 *         schema:
 *           type: string
 *         description: Session ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               message:
 *                 type: string
 *                 required: true
 *               language:
 *                 type: string
 *                 enum: [en, hi, ur, doi]
 *     responses:
 *       200:
 *         description: AI response generated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: true
 *                 response:
 *                   $ref: '#/components/schemas/AICounselorResponse'
 *       400:
 *         description: Invalid request data
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Session not found
 *       429:
 *         description: Rate limit exceeded
 */
router.post(
  '/session/:sessionId/message',
  authMiddleware,
  rateLimiter('message', 20, 60000),
  validation.validateMessage,
  async (req, res) => {
    try {
      const { sessionId } = req.params;
      const { message, language } = req.body;
      const userId = req.user.id;

      // Verify session ownership
      const session = await aiCounselorService.getSession(sessionId);
      if (!session || session.userId !== userId) {
        return res.status(404).json({
          success: false,
          message: 'Session not found or access denied'
        });
      }

      const response = await aiCounselorService.processMessage(
        sessionId,
        message,
        language
      );

      res.json({
        success: true,
        response,
        message: 'AI response generated successfully'
      });
    } catch (error) {
      console.error('Error processing message:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to process message',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
);

/**
 * @swagger
 * /api/ai-counselor/session/{sessionId}/history:
 *   get:
 *     summary: Get conversation history for a session
 *     tags: [AI Counselor]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: sessionId
 *         required: true
 *         schema:
 *           type: string
 *         description: Session ID
 *       - in: query
 *         name: limit
 *         schema:
 *           type: number
 *           default: 50
 *         description: Number of messages to retrieve
 *     responses:
 *       200:
 *         description: Conversation history retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: true
 *                 messages:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/ConversationMessage'
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Session not found
 */
router.get(
  '/session/:sessionId/history',
  authMiddleware,
  async (req, res) => {
    try {
      const { sessionId } = req.params;
      const { limit = 50 } = req.query;
      const userId = req.user.id;

      // Verify session ownership
      const session = await aiCounselorService.getSession(sessionId);
      if (!session || session.userId !== userId) {
        return res.status(404).json({
          success: false,
          message: 'Session not found or access denied'
        });
      }

      const messages = await aiCounselorService.getConversationHistory(
        sessionId,
        Number(limit)
      );

      res.json({
        success: true,
        messages,
        message: 'Conversation history retrieved successfully'
      });
    } catch (error) {
      console.error('Error getting conversation history:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve conversation history',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
);

/**
 * @swagger
 * /api/ai-counselor/session/{sessionId}/analytics:
 *   get:
 *     summary: Get session analytics and insights
 *     tags: [AI Counselor]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: sessionId
 *         required: true
 *         schema:
 *           type: string
 *         description: Session ID
 *     responses:
 *       200:
 *         description: Session analytics retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: true
 *                 analytics:
 *                   type: object
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Session not found
 */
router.get(
  '/session/:sessionId/analytics',
  authMiddleware,
  async (req, res) => {
    try {
      const { sessionId } = req.params;
      const userId = req.user.id;

      // Verify session ownership
      const session = await aiCounselorService.getSession(sessionId);
      if (!session || session.userId !== userId) {
        return res.status(404).json({
          success: false,
          message: 'Session not found or access denied'
        });
      }

      const analytics = await aiCounselorService.getSessionAnalytics(sessionId);

      res.json({
        success: true,
        analytics,
        message: 'Session analytics retrieved successfully'
      });
    } catch (error) {
      console.error('Error getting session analytics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve session analytics',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
);

/**
 * @swagger
 * /api/ai-counselor/session/{sessionId}/end:
 *   post:
 *     summary: End an AI counseling session
 *     tags: [AI Counselor]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: sessionId
 *         required: true
 *         schema:
 *           type: string
 *         description: Session ID
 *     responses:
 *       200:
 *         description: Session ended successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: true
 *                 message: string
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Session not found
 */
router.post(
  '/session/:sessionId/end',
  authMiddleware,
  async (req, res) => {
    try {
      const { sessionId } = req.params;
      const userId = req.user.id;

      // Verify session ownership
      const session = await aiCounselorService.getSession(sessionId);
      if (!session || session.userId !== userId) {
        return res.status(404).json({
          success: false,
          message: 'Session not found or access denied'
        });
      }

      await aiCounselorService.endSession(sessionId);

      res.json({
        success: true,
        message: 'AI counseling session ended successfully'
      });
    } catch (error) {
      console.error('Error ending session:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to end session',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
);

/**
 * @swagger
 * /api/ai-counselor/stats:
 *   get:
 *     summary: Get overall AI counselor statistics
 *     tags: [AI Counselor]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Statistics retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: true
 *                 stats:
 *                   $ref: '#/components/schemas/AICounselorStats'
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden - Admin access required
 */
router.get(
  '/stats',
  authMiddleware,
  async (req, res) => {
    try {
      // Check if user has admin privileges
      if (req.user.role !== 'admin') {
        return res.status(403).json({
          success: false,
          message: 'Admin access required to view counselor statistics'
        });
      }

      const stats = await aiCounselorService.getCounselorStats();

      res.json({
        success: true,
        stats,
        message: 'AI counselor statistics retrieved successfully'
      });
    } catch (error) {
      console.error('Error getting counselor stats:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve counselor statistics',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
);

/**
 * @swagger
 * /api/ai-counselor/languages:
 *   get:
 *     summary: Get supported languages and their configurations
 *     tags: [AI Counselor]
 *     responses:
 *       200:
 *         description: Languages retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: true
 *                 languages:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/LanguageConfig'
 *       500:
 *         description: Internal server error
 */
router.get('/languages', async (req, res) => {
  try {
    const languages = [
      {
        code: 'en',
        name: 'English',
        nativeName: 'English',
        culturalContext: ['Western', 'Global'],
        greetingPatterns: ['Hello', 'Hi', 'Good morning', 'Good afternoon'],
        formalityLevels: 'mixed'
      },
      {
        code: 'hi',
        name: 'Hindi',
        nativeName: 'हिंदी',
        culturalContext: ['Indian', 'South Asian'],
        greetingPatterns: ['नमस्ते', 'नमस्कार', 'सुप्रभात', 'शुभ दिन'],
        formalityLevels: 'formal'
      },
      {
        code: 'ur',
        name: 'Urdu',
        nativeName: 'اردو',
        culturalContext: ['Indian', 'Pakistani', 'South Asian'],
        greetingPatterns: ['السلام علیکم', 'آداب', 'خوش آمدید'],
        formalityLevels: 'formal'
      },
      {
        code: 'doi',
        name: 'Dogri',
        nativeName: 'डोगरी',
        culturalContext: ['Indian', 'Jammu & Kashmir', 'Himalayan'],
        greetingPatterns: ['जय देव', 'नमस्कार', 'सत श्री अकाल'],
        formalityLevels: 'formal'
      }
    ];

    res.json({
      success: true,
      languages,
      message: 'Supported languages retrieved successfully'
    });
  } catch (error) {
    console.error('Error getting languages:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve supported languages',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * @swagger
 * /api/ai-counselor/health:
 *   get:
 *     summary: Check AI counselor service health
 *     tags: [AI Counselor]
 *     responses:
 *       200:
 *         description: Service is healthy
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: true
 *                 status: string
 *                 timestamp: string
 *                 uptime: number
 *       500:
 *         description: Service is unhealthy
 */
router.get('/health', async (req, res) => {
  try {
    // Check Redis connection
    await redis.ping();
    
    // Check Gemini API key
    const geminiApiKey = process.env.GEMINI_API_KEY;
    
    res.json({
      success: true,
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      services: {
        redis: 'connected',
        gemini: geminiApiKey ? 'configured' : 'not_configured'
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

export default router;
