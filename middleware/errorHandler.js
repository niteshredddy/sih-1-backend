"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleUncaughtException = exports.handleUnhandledRejection = exports.gracefulShutdown = exports.healthCheckErrorHandler = exports.formatValidationError = exports.notFoundHandler = exports.asyncHandler = exports.errorHandler = exports.DatabaseError = exports.ExternalServiceError = exports.RateLimitError = exports.ConflictError = exports.ForbiddenError = exports.UnauthorizedError = exports.NotFoundError = exports.ValidationError = exports.CustomError = void 0;
const joi_1 = require("joi");
const errors_1 = require("@elastic/elasticsearch/lib/errors");
class CustomError extends Error {
    constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', isOperational = true, details) {
        super(message);
        this.statusCode = statusCode;
        this.code = code;
        this.isOperational = isOperational;
        this.details = details;
        Error.captureStackTrace(this, this.constructor);
    }
}
exports.CustomError = CustomError;
// Specific error classes
class ValidationError extends CustomError {
    constructor(message, details) {
        super(message, 400, 'VALIDATION_ERROR', true, details);
    }
}
exports.ValidationError = ValidationError;
class NotFoundError extends CustomError {
    constructor(resource, id) {
        const message = id ? `${resource} with ID ${id} not found` : `${resource} not found`;
        super(message, 404, 'NOT_FOUND', true);
    }
}
exports.NotFoundError = NotFoundError;
class UnauthorizedError extends CustomError {
    constructor(message = 'Unauthorized access') {
        super(message, 401, 'UNAUTHORIZED', true);
    }
}
exports.UnauthorizedError = UnauthorizedError;
class ForbiddenError extends CustomError {
    constructor(message = 'Forbidden access') {
        super(message, 403, 'FORBIDDEN', true);
    }
}
exports.ForbiddenError = ForbiddenError;
class ConflictError extends CustomError {
    constructor(message, details) {
        super(message, 409, 'CONFLICT', true, details);
    }
}
exports.ConflictError = ConflictError;
class RateLimitError extends CustomError {
    constructor(message = 'Rate limit exceeded') {
        super(message, 429, 'RATE_LIMIT_EXCEEDED', true);
    }
}
exports.RateLimitError = RateLimitError;
class ExternalServiceError extends CustomError {
    constructor(service, message) {
        super(message || `External service ${service} is unavailable`, 503, 'EXTERNAL_SERVICE_ERROR', true, { service });
    }
}
exports.ExternalServiceError = ExternalServiceError;
class DatabaseError extends CustomError {
    constructor(operation, details) {
        super(`Database operation failed: ${operation}`, 500, 'DATABASE_ERROR', true, details);
    }
}
exports.DatabaseError = DatabaseError;
// Error handler middleware
const errorHandler = (error, req, res, next) => {
    let statusCode = error.statusCode || 500;
    let message = error.message || 'Internal Server Error';
    let code = error.code || 'INTERNAL_ERROR';
    let details = error.details;
    // Handle specific error types
    if (error instanceof joi_1.ValidationError) {
        statusCode = 400;
        code = 'VALIDATION_ERROR';
        // Handle Joi validation errors
        if (error.details && Array.isArray(error.details)) {
            details = error.details.map((detail) => ({
                field: detail.path?.join('.'),
                message: detail.message,
                value: detail.context?.value
            }));
        }
    }
    // Handle Elasticsearch errors
    if (error instanceof errors_1.ElasticsearchClientError) {
        statusCode = 500;
        code = 'ELASTICSEARCH_ERROR';
        message = 'Search service temporarily unavailable';
        // Log the actual error for debugging
        console.error('Elasticsearch Error:', {
            name: error.name,
            message: error.message,
            meta: error.meta
        });
    }
    // Handle MongoDB/Database errors
    if (error.name === 'MongoError' || error.name === 'MongooseError') {
        statusCode = 500;
        code = 'DATABASE_ERROR';
        message = 'Database operation failed';
    }
    // Handle JWT errors
    if (error.name === 'JsonWebTokenError') {
        statusCode = 401;
        code = 'INVALID_TOKEN';
        message = 'Invalid authentication token';
    }
    if (error.name === 'TokenExpiredError') {
        statusCode = 401;
        code = 'TOKEN_EXPIRED';
        message = 'Authentication token has expired';
    }
    // Handle multer errors (file upload)
    if (error.name === 'MulterError') {
        statusCode = 400;
        code = 'FILE_UPLOAD_ERROR';
        switch (error.code) {
            case 'LIMIT_FILE_SIZE':
                message = 'File size too large';
                break;
            case 'LIMIT_FILE_COUNT':
                message = 'Too many files uploaded';
                break;
            case 'LIMIT_UNEXPECTED_FILE':
                message = 'Unexpected file field';
                break;
            default:
                message = 'File upload error';
        }
    }
    // Handle Redis errors
    if (error.message?.includes('Redis') || error.message?.includes('ECONNREFUSED')) {
        statusCode = 503;
        code = 'CACHE_SERVICE_ERROR';
        message = 'Cache service temporarily unavailable';
    }
    // Handle rate limiting errors
    if (error.message?.includes('Too many requests')) {
        statusCode = 429;
        code = 'RATE_LIMIT_EXCEEDED';
        message = 'Too many requests, please try again later';
    }
    // Log error for monitoring
    logError(error, req, {
        statusCode,
        code,
        message,
        details
    });
    // Send error response
    const errorResponse = {
        success: false,
        error: {
            code,
            message,
            timestamp: new Date().toISOString(),
            path: req.path,
            method: req.method
        }
    };
    // Include details in development or for validation errors
    if (process.env.NODE_ENV === 'development' || statusCode === 400) {
        if (details) {
            errorResponse.error.details = details;
        }
        if (process.env.NODE_ENV === 'development' && error.stack) {
            errorResponse.error.stack = error.stack;
        }
    }
    // Include request ID if available
    if (req.headers['x-request-id']) {
        errorResponse.error.requestId = req.headers['x-request-id'];
    }
    res.status(statusCode).json(errorResponse);
};
exports.errorHandler = errorHandler;
// Async error wrapper
const asyncHandler = (fn) => {
    return (req, res, next) => {
        Promise.resolve(fn(req, res, next)).catch(next);
    };
};
exports.asyncHandler = asyncHandler;
// 404 handler
const notFoundHandler = (req, res, next) => {
    const error = new NotFoundError(`Route ${req.originalUrl}`);
    next(error);
};
exports.notFoundHandler = notFoundHandler;
// Error logging function
const logError = (error, req, errorInfo) => {
    const logData = {
        timestamp: new Date().toISOString(),
        level: errorInfo.statusCode >= 500 ? 'error' : 'warn',
        message: errorInfo.message,
        code: errorInfo.code,
        statusCode: errorInfo.statusCode,
        method: req.method,
        url: req.originalUrl,
        userAgent: req.get('User-Agent'),
        ip: req.ip,
        userId: req.user?.id,
        requestId: req.headers['x-request-id'],
        stack: error.stack,
        details: errorInfo.details
    };
    // Log to console (in production, you might want to use a proper logging service)
    if (errorInfo.statusCode >= 500) {
        console.error('Server Error:', logData);
    }
    else {
        console.warn('Client Error:', logData);
    }
    // Here you could send to external logging services like:
    // - Winston
    // - Bunyan
    // - Sentry
    // - CloudWatch
    // - ELK Stack
};
// Validation error formatter
const formatValidationError = (error) => {
    if (!error.details)
        return null;
    const formattedErrors = {};
    error.details.forEach((detail) => {
        const field = detail.path?.join('.') || 'unknown';
        formattedErrors[field] = {
            message: detail.message,
            value: detail.context?.value,
            type: detail.type
        };
    });
    return formattedErrors;
};
exports.formatValidationError = formatValidationError;
// Health check error handler
const healthCheckErrorHandler = (error) => {
    return {
        status: 'error',
        timestamp: new Date().toISOString(),
        error: {
            message: error.message,
            code: error.code || 'HEALTH_CHECK_FAILED'
        }
    };
};
exports.healthCheckErrorHandler = healthCheckErrorHandler;
// Graceful shutdown handler
const gracefulShutdown = (server, signal) => {
    console.log(`Received ${signal}. Starting graceful shutdown...`);
    server.close((err) => {
        if (err) {
            console.error('Error during server shutdown:', err);
            process.exit(1);
        }
        console.log('Server closed successfully');
        process.exit(0);
    });
    // Force shutdown after 30 seconds
    setTimeout(() => {
        console.error('Forced shutdown due to timeout');
        process.exit(1);
    }, 30000);
};
exports.gracefulShutdown = gracefulShutdown;
// Unhandled rejection handler
const handleUnhandledRejection = (reason, promise) => {
    console.error('Unhandled Promise Rejection:', {
        reason,
        promise,
        timestamp: new Date().toISOString()
    });
    // In production, you might want to exit the process
    if (process.env.NODE_ENV === 'production') {
        process.exit(1);
    }
};
exports.handleUnhandledRejection = handleUnhandledRejection;
// Uncaught exception handler
const handleUncaughtException = (error) => {
    console.error('Uncaught Exception:', {
        message: error.message,
        stack: error.stack,
        timestamp: new Date().toISOString()
    });
    // Exit the process as the application is in an undefined state
    process.exit(1);
};
exports.handleUncaughtException = handleUncaughtException;
//# sourceMappingURL=errorHandler.js.map