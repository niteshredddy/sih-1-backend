"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.academicRoadmapValidation = void 0;
const express_validator_1 = require("express-validator");
const validation_1 = require("../validation");
exports.academicRoadmapValidation = {
    /**
     * Validate performance analysis request
     */
    validatePerformanceAnalysis: [
        (0, express_validator_1.body)('studentId')
            .isUUID(4)
            .withMessage('Student ID must be a valid UUID'),
        (0, express_validator_1.body)('performance')
            .isObject()
            .withMessage('Performance data must be an object'),
        (0, express_validator_1.body)('performance.academicYear')
            .isString()
            .trim()
            .isLength({ min: 4, max: 10 })
            .withMessage('Academic year must be between 4-10 characters'),
        (0, express_validator_1.body)('performance.subjects')
            .isArray({ min: 1 })
            .withMessage('At least one subject must be provided'),
        (0, express_validator_1.body)('performance.subjects.*.subject')
            .isString()
            .trim()
            .isLength({ min: 1, max: 100 })
            .withMessage('Subject name must be between 1-100 characters'),
        (0, express_validator_1.body)('performance.subjects.*.grade')
            .isString()
            .trim()
            .isLength({ min: 1, max: 10 })
            .withMessage('Grade must be between 1-10 characters'),
        (0, express_validator_1.body)('performance.subjects.*.score')
            .isNumeric()
            .isFloat({ min: 0 })
            .withMessage('Score must be a positive number'),
        (0, express_validator_1.body)('performance.subjects.*.maxScore')
            .isNumeric()
            .isFloat({ min: 1 })
            .withMessage('Max score must be at least 1'),
        (0, express_validator_1.body)('performance.subjects.*.percentage')
            .isNumeric()
            .isFloat({ min: 0, max: 100 })
            .withMessage('Percentage must be between 0-100'),
        (0, express_validator_1.body)('performance.overallGPA')
            .isNumeric()
            .isFloat({ min: 0, max: 4 })
            .withMessage('Overall GPA must be between 0-4'),
        (0, express_validator_1.body)('performance.strengths')
            .isArray()
            .withMessage('Strengths must be an array'),
        (0, express_validator_1.body)('performance.weaknesses')
            .isArray()
            .withMessage('Weaknesses must be an array'),
        (0, express_validator_1.body)('performance.improvementAreas')
            .isArray()
            .withMessage('Improvement areas must be an array'),
        (0, express_validator_1.body)('language')
            .optional()
            .isIn(['en', 'hi', 'ur', 'doi'])
            .withMessage('Language must be one of: en, hi, ur, doi'),
        validation_1.validateRequest
    ],
    /**
     * Validate roadmap creation request
     */
    validateRoadmapCreation: [
        (0, express_validator_1.body)('studentId')
            .isUUID(4)
            .withMessage('Student ID must be a valid UUID'),
        (0, express_validator_1.body)('goals')
            .isArray({ min: 1 })
            .withMessage('At least one goal must be provided'),
        (0, express_validator_1.body)('goals.*.title')
            .isString()
            .trim()
            .isLength({ min: 5, max: 200 })
            .withMessage('Goal title must be between 5-200 characters'),
        (0, express_validator_1.body)('goals.*.description')
            .isString()
            .trim()
            .isLength({ min: 10, max: 1000 })
            .withMessage('Goal description must be between 10-1000 characters'),
        (0, express_validator_1.body)('goals.*.category')
            .isString()
            .trim()
            .isLength({ min: 1, max: 100 })
            .withMessage('Goal category must be between 1-100 characters'),
        (0, express_validator_1.body)('goals.*.priority')
            .isIn(['low', 'medium', 'high', 'critical'])
            .withMessage('Priority must be one of: low, medium, high, critical'),
        (0, express_validator_1.body)('goals.*.timeline')
            .isIn(['short_term', 'medium_term', 'long_term'])
            .withMessage('Timeline must be one of: short_term, medium_term, long_term'),
        (0, express_validator_1.body)('goals.*.targetDate')
            .isISO8601()
            .withMessage('Target date must be a valid ISO 8601 date'),
        (0, express_validator_1.body)('goals.*.estimatedEffort')
            .isNumeric()
            .isFloat({ min: 0.5 })
            .withMessage('Estimated effort must be at least 0.5 hours'),
        (0, express_validator_1.body)('targetCollege')
            .optional()
            .isString()
            .trim()
            .isLength({ min: 1, max: 200 })
            .withMessage('Target college must be between 1-200 characters'),
        (0, express_validator_1.body)('targetProgram')
            .optional()
            .isString()
            .trim()
            .isLength({ min: 1, max: 200 })
            .withMessage('Target program must be between 1-200 characters'),
        (0, express_validator_1.body)('admissionYear')
            .optional()
            .isInt({ min: new Date().getFullYear(), max: new Date().getFullYear() + 10 })
            .withMessage('Admission year must be between current year and 10 years ahead'),
        validation_1.validateRequest
    ],
    /**
     * Validate roadmap optimization request
     */
    validateRoadmapOptimization: [
        (0, express_validator_1.param)('roadmapId')
            .isUUID(4)
            .withMessage('Roadmap ID must be a valid UUID'),
        (0, express_validator_1.body)('reason')
            .isString()
            .trim()
            .isLength({ min: 10, max: 500 })
            .withMessage('Optimization reason must be between 10-500 characters'),
        (0, express_validator_1.body)('performanceData')
            .optional()
            .isObject()
            .withMessage('Performance data must be an object'),
        (0, express_validator_1.body)('newGoals')
            .optional()
            .isArray()
            .withMessage('New goals must be an array'),
        (0, express_validator_1.body)('constraints')
            .optional()
            .isObject()
            .withMessage('Constraints must be an object'),
        validation_1.validateRequest
    ],
    /**
     * Validate learning resource recommendation request
     */
    validateResourceRecommendation: [
        (0, express_validator_1.body)('studentId')
            .isUUID(4)
            .withMessage('Student ID must be a valid UUID'),
        (0, express_validator_1.body)('subject')
            .isString()
            .trim()
            .isLength({ min: 1, max: 100 })
            .withMessage('Subject must be between 1-100 characters'),
        (0, express_validator_1.body)('difficulty')
            .isIn(['beginner', 'intermediate', 'advanced'])
            .withMessage('Difficulty must be one of: beginner, intermediate, advanced'),
        (0, express_validator_1.body)('learningStyle')
            .isString()
            .trim()
            .isLength({ min: 1, max: 100 })
            .withMessage('Learning style must be between 1-100 characters'),
        (0, express_validator_1.body)('preferences')
            .optional()
            .isObject()
            .withMessage('Preferences must be an object'),
        (0, express_validator_1.body)('constraints')
            .optional()
            .isObject()
            .withMessage('Constraints must be an object'),
        validation_1.validateRequest
    ],
    /**
     * Validate progress tracking request
     */
    validateProgressTracking: [
        (0, express_validator_1.body)('studentId')
            .isUUID(4)
            .withMessage('Student ID must be a valid UUID'),
        (0, express_validator_1.body)('goalId')
            .isUUID(4)
            .withMessage('Goal ID must be a valid UUID'),
        (0, express_validator_1.body)('milestoneId')
            .isUUID(4)
            .withMessage('Milestone ID must be a valid UUID'),
        (0, express_validator_1.body)('activityId')
            .isUUID(4)
            .withMessage('Activity ID must be a valid UUID'),
        (0, express_validator_1.body)('performance')
            .isNumeric()
            .isFloat({ min: 0, max: 100 })
            .withMessage('Performance must be between 0-100'),
        (0, express_validator_1.body)('duration')
            .isNumeric()
            .isFloat({ min: 0.1 })
            .withMessage('Duration must be at least 0.1 hours'),
        (0, express_validator_1.body)('notes')
            .optional()
            .isString()
            .trim()
            .isLength({ max: 1000 })
            .withMessage('Notes must not exceed 1000 characters'),
        (0, express_validator_1.body)('difficulty')
            .optional()
            .isIn(['easier', 'same', 'harder'])
            .withMessage('Difficulty adjustment must be one of: easier, same, harder'),
        validation_1.validateRequest
    ],
    /**
     * Validate guardian progress report request
     */
    validateGuardianReport: [
        (0, express_validator_1.body)('guardianId')
            .isUUID(4)
            .withMessage('Guardian ID must be a valid UUID'),
        (0, express_validator_1.body)('studentId')
            .isUUID(4)
            .withMessage('Student ID must be a valid UUID'),
        (0, express_validator_1.body)('period')
            .isIn(['weekly', 'monthly', 'quarterly'])
            .withMessage('Period must be one of: weekly, monthly, quarterly'),
        (0, express_validator_1.body)('startDate')
            .optional()
            .isISO8601()
            .withMessage('Start date must be a valid ISO 8601 date'),
        (0, express_validator_1.body)('endDate')
            .optional()
            .isISO8601()
            .withMessage('End date must be a valid ISO 8601 date'),
        (0, express_validator_1.body)('includeDetails')
            .optional()
            .isBoolean()
            .withMessage('Include details must be a boolean'),
        validation_1.validateRequest
    ],
    /**
     * Validate learning platform integration request
     */
    validatePlatformIntegration: [
        (0, express_validator_1.body)('platformId')
            .isString()
            .trim()
            .isLength({ min: 1, max: 100 })
            .withMessage('Platform ID must be between 1-100 characters'),
        (0, express_validator_1.body)('studentId')
            .isUUID(4)
            .withMessage('Student ID must be a valid UUID'),
        (0, express_validator_1.body)('syncData')
            .optional()
            .isBoolean()
            .withMessage('Sync data must be a boolean'),
        (0, express_validator_1.body)('apiKey')
            .optional()
            .isString()
            .trim()
            .isLength({ min: 1, max: 500 })
            .withMessage('API key must be between 1-500 characters'),
        (0, express_validator_1.body)('preferences')
            .optional()
            .isObject()
            .withMessage('Preferences must be an object'),
        validation_1.validateRequest
    ],
    /**
     * Validate analytics request
     */
    validateAnalyticsRequest: [
        (0, express_validator_1.param)('timeframe')
            .isIn(['week', 'month', 'quarter', 'year', 'custom'])
            .withMessage('Timeframe must be one of: week, month, quarter, year, custom'),
        (0, express_validator_1.query)('startDate')
            .optional()
            .isISO8601()
            .withMessage('Start date must be a valid ISO 8601 date'),
        (0, express_validator_1.query)('endDate')
            .optional()
            .isISO8601()
            .withMessage('End date must be a valid ISO 8601 date'),
        (0, express_validator_1.query)('studentId')
            .optional()
            .isUUID(4)
            .withMessage('Student ID must be a valid UUID'),
        (0, express_validator_1.query)('category')
            .optional()
            .isString()
            .trim()
            .isLength({ min: 1, max: 100 })
            .withMessage('Category must be between 1-100 characters'),
        validation_1.validateRequest
    ],
    /**
     * Validate coaching center search request
     */
    validateCoachingCenterSearch: [
        (0, express_validator_1.query)('location')
            .isString()
            .trim()
            .isLength({ min: 1, max: 200 })
            .withMessage('Location must be between 1-200 characters'),
        (0, express_validator_1.query)('subject')
            .optional()
            .isString()
            .trim()
            .isLength({ min: 1, max: 100 })
            .withMessage('Subject must be between 1-100 characters'),
        (0, express_validator_1.query)('maxDistance')
            .optional()
            .isNumeric()
            .isFloat({ min: 0.1, max: 100 })
            .withMessage('Max distance must be between 0.1-100 km'),
        (0, express_validator_1.query)('maxPrice')
            .optional()
            .isNumeric()
            .isFloat({ min: 0 })
            .withMessage('Max price must be a positive number'),
        (0, express_validator_1.query)('rating')
            .optional()
            .isNumeric()
            .isFloat({ min: 1, max: 5 })
            .withMessage('Rating must be between 1-5'),
        validation_1.validateRequest
    ],
    /**
     * Validate achievement request
     */
    validateAchievementRequest: [
        (0, express_validator_1.query)('studentId')
            .isUUID(4)
            .withMessage('Student ID must be a valid UUID'),
        (0, express_validator_1.query)('category')
            .optional()
            .isString()
            .trim()
            .isLength({ min: 1, max: 100 })
            .withMessage('Category must be between 1-100 characters'),
        (0, express_validator_1.query)('rarity')
            .optional()
            .isIn(['common', 'rare', 'epic', 'legendary'])
            .withMessage('Rarity must be one of: common, rare, epic, legendary'),
        (0, express_validator_1.query)('unlockedAfter')
            .optional()
            .isISO8601()
            .withMessage('Unlocked after date must be a valid ISO 8601 date'),
        (0, express_validator_1.query)('unlockedBefore')
            .optional()
            .isISO8601()
            .withMessage('Unlocked before date must be a valid ISO 8601 date'),
        validation_1.validateRequest
    ],
    /**
     * Validate student preferences update
     */
    validatePreferencesUpdate: [
        (0, express_validator_1.body)('studentId')
            .isUUID(4)
            .withMessage('Student ID must be a valid UUID'),
        (0, express_validator_1.body)('preferences')
            .isObject()
            .withMessage('Preferences must be an object'),
        (0, express_validator_1.body)('preferences.learningStyle')
            .optional()
            .isString()
            .trim()
            .isLength({ min: 1, max: 100 })
            .withMessage('Learning style must be between 1-100 characters'),
        (0, express_validator_1.body)('preferences.subjects')
            .optional()
            .isArray()
            .withMessage('Subjects must be an array'),
        (0, express_validator_1.body)('preferences.difficultyPreference')
            .optional()
            .isIn(['easier', 'balanced', 'challenging'])
            .withMessage('Difficulty preference must be one of: easier, balanced, challenging'),
        (0, express_validator_1.body)('preferences.studyTime')
            .optional()
            .isObject()
            .withMessage('Study time preferences must be an object'),
        (0, express_validator_1.body)('preferences.studyTime.preferredHours')
            .optional()
            .isArray()
            .withMessage('Preferred study hours must be an array'),
        (0, express_validator_1.body)('preferences.studyTime.maxDailyHours')
            .optional()
            .isNumeric()
            .isFloat({ min: 0.5, max: 24 })
            .withMessage('Max daily study hours must be between 0.5-24'),
        validation_1.validateRequest
    ],
    /**
     * Validate student constraints update
     */
    validateConstraintsUpdate: [
        (0, express_validator_1.body)('studentId')
            .isUUID(4)
            .withMessage('Student ID must be a valid UUID'),
        (0, express_validator_1.body)('constraints')
            .isObject()
            .withMessage('Constraints must be an object'),
        (0, express_validator_1.body)('constraints.financial')
            .optional()
            .isObject()
            .withMessage('Financial constraints must be an object'),
        (0, express_validator_1.body)('constraints.financial.maxMonthlyBudget')
            .optional()
            .isNumeric()
            .isFloat({ min: 0 })
            .withMessage('Max monthly budget must be a positive number'),
        (0, express_validator_1.body)('constraints.time')
            .optional()
            .isObject()
            .withMessage('Time constraints must be an object'),
        (0, express_validator_1.body)('constraints.time.maxStudyHoursPerDay')
            .optional()
            .isNumeric()
            .isFloat({ min: 0.5, max: 24 })
            .withMessage('Max study hours per day must be between 0.5-24'),
        (0, express_validator_1.body)('constraints.accessibility')
            .optional()
            .isObject()
            .withMessage('Accessibility constraints must be an object'),
        (0, express_validator_1.body)('constraints.accessibility.physicalLimitations')
            .optional()
            .isArray()
            .withMessage('Physical limitations must be an array'),
        (0, express_validator_1.body)('constraints.accessibility.technologyAccess')
            .optional()
            .isIn(['full', 'limited', 'minimal'])
            .withMessage('Technology access must be one of: full, limited, minimal'),
        validation_1.validateRequest
    ],
    /**
     * Validate milestone creation
     */
    validateMilestoneCreation: [
        (0, express_validator_1.body)('goalId')
            .isUUID(4)
            .withMessage('Goal ID must be a valid UUID'),
        (0, express_validator_1.body)('title')
            .isString()
            .trim()
            .isLength({ min: 5, max: 200 })
            .withMessage('Milestone title must be between 5-200 characters'),
        (0, express_validator_1.body)('description')
            .isString()
            .trim()
            .isLength({ min: 10, max: 1000 })
            .withMessage('Milestone description must be between 10-1000 characters'),
        (0, express_validator_1.body)('targetDate')
            .isISO8601()
            .withMessage('Target date must be a valid ISO 8601 date'),
        (0, express_validator_1.body)('weight')
            .isNumeric()
            .isFloat({ min: 1, max: 100 })
            .withMessage('Weight must be between 1-100'),
        (0, express_validator_1.body)('activities')
            .optional()
            .isArray()
            .withMessage('Activities must be an array'),
        (0, express_validator_1.body)('activities.*.title')
            .optional()
            .isString()
            .trim()
            .isLength({ min: 1, max: 200 })
            .withMessage('Activity title must be between 1-200 characters'),
        (0, express_validator_1.body)('activities.*.duration')
            .optional()
            .isNumeric()
            .isFloat({ min: 0.1 })
            .withMessage('Activity duration must be at least 0.1 hours'),
        validation_1.validateRequest
    ],
    /**
     * Validate activity completion
     */
    validateActivityCompletion: [
        (0, express_validator_1.body)('milestoneId')
            .isUUID(4)
            .withMessage('Milestone ID must be a valid UUID'),
        (0, express_validator_1.body)('activityId')
            .isUUID(4)
            .withMessage('Activity ID must be a valid UUID'),
        (0, express_validator_1.body)('completed')
            .isBoolean()
            .withMessage('Completed must be a boolean'),
        (0, express_validator_1.body)('performance')
            .optional()
            .isNumeric()
            .isFloat({ min: 0, max: 100 })
            .withMessage('Performance must be between 0-100'),
        (0, express_validator_1.body)('completionDate')
            .optional()
            .isISO8601()
            .withMessage('Completion date must be a valid ISO 8601 date'),
        (0, express_validator_1.body)('notes')
            .optional()
            .isString()
            .trim()
            .isLength({ max: 1000 })
            .withMessage('Notes must not exceed 1000 characters'),
        validation_1.validateRequest
    ]
};
exports.default = exports.academicRoadmapValidation;
//# sourceMappingURL=academicRoadmapValidation.js.map