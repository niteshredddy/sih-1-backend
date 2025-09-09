import { body, param, query } from 'express-validator';
import { validateRequest } from '../middleware/validation';

export const aiCounselorValidation = {
  /**
   * Validate session start request
   */
  validateSessionStart: [
    body('language')
      .optional()
      .isIn(['en', 'hi', 'ur', 'doi'])
      .withMessage('Language must be one of: en, hi, ur, doi'),
    
    body('userProfile')
      .optional()
      .isObject()
      .withMessage('User profile must be an object'),
    
    body('userProfile.name')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Name must be between 1 and 100 characters'),
    
    body('userProfile.age')
      .optional()
      .isInt({ min: 13, max: 100 })
      .withMessage('Age must be between 13 and 100'),
    
    body('userProfile.location')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 200 })
      .withMessage('Location must be between 1 and 200 characters'),
    
    body('userProfile.education')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Education must be between 1 and 100 characters'),
    
    validateRequest
  ],

  /**
   * Validate message request
   */
  validateMessage: [
    param('sessionId')
      .isUUID(4)
      .withMessage('Session ID must be a valid UUID'),
    
    body('message')
      .isString()
      .trim()
      .isLength({ min: 1, max: 2000 })
      .withMessage('Message must be between 1 and 2000 characters'),
    
    body('language')
      .optional()
      .isIn(['en', 'hi', 'ur', 'doi'])
      .withMessage('Language must be one of: en, hi, ur, doi'),
    
    validateRequest
  ],

  /**
   * Validate session ID parameter
   */
  validateSessionId: [
    param('sessionId')
      .isUUID(4)
      .withMessage('Session ID must be a valid UUID'),
    
    validateRequest
  ],

  /**
   * Validate conversation history request
   */
  validateConversationHistory: [
    param('sessionId')
      .isUUID(4)
      .withMessage('Session ID must be a valid UUID'),
    
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('Limit must be between 1 and 100'),
    
    validateRequest
  ],

  /**
   * Validate session end request
   */
  validateSessionEnd: [
    param('sessionId')
      .isUUID(4)
      .withMessage('Session ID must be a valid UUID'),
    
    validateRequest
  ],

  /**
   * Validate admin access for statistics
   */
  validateAdminAccess: [
    body('adminToken')
      .optional()
      .isString()
      .withMessage('Admin token must be a string'),
    
    validateRequest
  ],

  /**
   * Validate language preference update
   */
  validateLanguageUpdate: [
    body('language')
      .isIn(['en', 'hi', 'ur', 'doi'])
      .withMessage('Language must be one of: en, hi, ur, doi'),
    
    validateRequest
  ],

  /**
   * Validate user profile update
   */
  validateProfileUpdate: [
    body('name')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Name must be between 1 and 100 characters'),
    
    body('age')
      .optional()
      .isInt({ min: 13, max: 100 })
      .withMessage('Age must be between 13 and 100'),
    
    body('location')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 200 })
      .withMessage('Location must be between 1 and 200 characters'),
    
    body('education')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Education must be between 1 and 100 characters'),
    
    body('interests')
      .optional()
      .isArray()
      .withMessage('Interests must be an array'),
    
    body('interests.*')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Each interest must be between 1 and 100 characters'),
    
    body('careerGoals')
      .optional()
      .isArray()
      .withMessage('Career goals must be an array'),
    
    body('careerGoals.*.field')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Career goal field must be between 1 and 100 characters'),
    
    body('careerGoals.*.role')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Career goal role must be between 1 and 100 characters'),
    
    body('careerGoals.*.timeline')
      .optional()
      .isIn(['short_term', 'medium_term', 'long_term'])
      .withMessage('Timeline must be one of: short_term, medium_term, long_term'),
    
    body('careerGoals.*.priority')
      .optional()
      .isIn(['high', 'medium', 'low'])
      .withMessage('Priority must be one of: high, medium, low'),
    
    body('learningStyle')
      .optional()
      .isObject()
      .withMessage('Learning style must be an object'),
    
    body('learningStyle.visual')
      .optional()
      .isFloat({ min: 0, max: 10 })
      .withMessage('Visual learning score must be between 0 and 10'),
    
    body('learningStyle.auditory')
      .optional()
      .isFloat({ min: 0, max: 10 })
      .withMessage('Auditory learning score must be between 0 and 10'),
    
    body('learningStyle.kinesthetic')
      .optional()
      .isFloat({ min: 0, max: 10 })
      .withMessage('Kinesthetic learning score must be between 0 and 10'),
    
    body('learningStyle.reading')
      .optional()
      .isFloat({ min: 0, max: 10 })
      .withMessage('Reading learning score must be between 0 and 10'),
    
    body('learningStyle.social')
      .optional()
      .isFloat({ min: 0, max: 10 })
      .withMessage('Social learning score must be between 0 and 10'),
    
    body('learningStyle.solitary')
      .optional()
      .isFloat({ min: 0, max: 10 })
      .withMessage('Solitary learning score must be between 0 and 10'),
    
    body('culturalBackground')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Cultural background must be between 1 and 100 characters'),
    
    body('accessibility.needs')
      .optional()
      .isArray()
      .withMessage('Accessibility needs must be an array'),
    
    body('accessibility.needs.*')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Each accessibility need must be between 1 and 100 characters'),
    
    body('accessibility.accommodations')
      .optional()
      .isArray()
      .withMessage('Accessibility accommodations must be an array'),
    
    body('accessibility.accommodations.*')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 200 })
      .withMessage('Each accommodation must be between 1 and 200 characters'),
    
    validateRequest
  ],

  /**
   * Validate feedback submission
   */
  validateFeedback: [
    body('sessionId')
      .isUUID(4)
      .withMessage('Session ID must be a valid UUID'),
    
    body('rating')
      .isInt({ min: 1, max: 5 })
      .withMessage('Rating must be between 1 and 5'),
    
    body('feedback')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 1000 })
      .withMessage('Feedback must be between 1 and 1000 characters'),
    
    body('category')
      .optional()
      .isIn(['general', 'technical', 'cultural', 'emotional', 'other'])
      .withMessage('Category must be one of: general, technical, cultural, emotional, other'),
    
    validateRequest
  ],

  /**
   * Validate escalation request
   */
  validateEscalation: [
    body('sessionId')
      .isUUID(4)
      .withMessage('Session ID must be a valid UUID'),
    
    body('reason')
      .isString()
      .trim()
      .isLength({ min: 10, max: 500 })
      .withMessage('Escalation reason must be between 10 and 500 characters'),
    
    body('urgency')
      .isIn(['low', 'medium', 'high', 'critical'])
      .withMessage('Urgency must be one of: low, medium, high, critical'),
    
    body('preferredLanguage')
      .optional()
      .isIn(['en', 'hi', 'ur', 'doi'])
      .withMessage('Preferred language must be one of: en, hi, ur, doi'),
    
    validateRequest
  ],

  /**
   * Validate cost analysis request
   */
  validateCostAnalysis: [
    body('startDate')
      .isISO8601()
      .withMessage('Start date must be a valid ISO 8601 date'),
    
    body('endDate')
      .isISO8601()
      .withMessage('End date must be a valid ISO 8601 date'),
    
    body('userId')
      .optional()
      .isUUID(4)
      .withMessage('User ID must be a valid UUID'),
    
    body('sessionId')
      .optional()
      .isUUID(4)
      .withMessage('Session ID must be a valid UUID'),
    
    validateRequest
  ],

  /**
   * Validate performance metrics request
   */
  validatePerformanceMetrics: [
    query('timeframe')
      .optional()
      .isIn(['hour', 'day', 'week', 'month', 'year'])
      .withMessage('Timeframe must be one of: hour, day, week, month, year'),
    
    query('language')
      .optional()
      .isIn(['en', 'hi', 'ur', 'doi'])
      .withMessage('Language must be one of: en, hi, ur, doi'),
    
    query('intent')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 50 })
      .withMessage('Intent must be between 1 and 50 characters'),
    
    validateRequest
  ]
};

export default aiCounselorValidation;
