import { Request, Response, NextFunction } from 'express';
import Joi from 'joi';

// Optional Elasticsearch error handling
let ElasticsearchClientError: any;
try {
  const esErrors = require('@elastic/elasticsearch/lib/errors');
  ElasticsearchClientError = esErrors.ElasticsearchClientError;
} catch (error) {
  // Elasticsearch not available, skip specific error handling
  ElasticsearchClientError = null;
}

export interface AppError extends Error {
  statusCode?: number;
  code?: string;
  isOperational?: boolean;
  details?: any;
  meta?: any;
}

export class CustomError extends Error implements AppError {
  public statusCode: number;
  public code: string;
  public isOperational: boolean;
  public details?: any;

  constructor(
    message: string,
    statusCode: number = 500,
    code: string = 'INTERNAL_ERROR',
    isOperational: boolean = true,
    details?: any
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    this.details = details;
    
    Error.captureStackTrace(this, this.constructor);
  }
}

// Specific error classes
export class ValidationError extends CustomError {
  constructor(message: string, details?: any) {
    super(message, 400, 'VALIDATION_ERROR', true, details);
  }
}

export class NotFoundError extends CustomError {
  constructor(resource: string, id?: string) {
    const message = id ? `${resource} with ID ${id} not found` : `${resource} not found`;
    super(message, 404, 'NOT_FOUND', true);
  }
}

export class UnauthorizedError extends CustomError {
  constructor(message: string = 'Unauthorized access') {
    super(message, 401, 'UNAUTHORIZED', true);
  }
}

export class ForbiddenError extends CustomError {
  constructor(message: string = 'Forbidden access') {
    super(message, 403, 'FORBIDDEN', true);
  }
}

export class ConflictError extends CustomError {
  constructor(message: string, details?: any) {
    super(message, 409, 'CONFLICT', true, details);
  }
}

export class RateLimitError extends CustomError {
  constructor(message: string = 'Rate limit exceeded') {
    super(message, 429, 'RATE_LIMIT_EXCEEDED', true);
  }
}

export class ExternalServiceError extends CustomError {
  constructor(service: string, message?: string) {
    super(
      message || `External service ${service} is unavailable`,
      503,
      'EXTERNAL_SERVICE_ERROR',
      true,
      { service }
    );
  }
}

export class DatabaseError extends CustomError {
  constructor(operation: string, details?: any) {
    super(
      `Database operation failed: ${operation}`,
      500,
      'DATABASE_ERROR',
      true,
      details
    );
  }
}

// Error handler middleware
export const errorHandler = (
  error: AppError,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  let statusCode = error.statusCode || 500;
  let message = error.message || 'Internal Server Error';
  let code = error.code || 'INTERNAL_ERROR';
  let details = error.details;

  // Handle specific error types
  if (error instanceof ValidationError) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    
    // Handle Joi validation errors
    if (error.details && Array.isArray(error.details)) {
      details = error.details.map((detail: any) => ({
        field: detail.path?.join('.'),
        message: detail.message,
        value: detail.context?.value
      }));
    }
  }

  // Handle Elasticsearch errors
  if (error instanceof ElasticsearchClientError) {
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
  const errorResponse: any = {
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
  if (process.env['NODE_ENV'] === 'development' || statusCode === 400) {
    if (details) {
      errorResponse.error.details = details;
    }

    if (process.env['NODE_ENV'] === 'development' && error.stack) {
      errorResponse.error.stack = error.stack;
    }
  }

  // Include request ID if available
  if (req.headers['x-request-id']) {
    errorResponse.error.requestId = req.headers['x-request-id'];
  }

  res.status(statusCode).json(errorResponse);
};

// Async error wrapper
export const asyncHandler = (fn: Function) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

// 404 handler
export const notFoundHandler = (req: Request, res: Response, next: NextFunction): void => {
  const error = new NotFoundError(`Route ${req.originalUrl}`);
  next(error);
};

// Error logging function
const logError = (
  error: AppError,
  req: Request,
  errorInfo: {
    statusCode: number;
    code: string;
    message: string;
    details?: any;
  }
): void => {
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
    userId: (req as any).user?.id,
    requestId: req.headers['x-request-id'],
    stack: error.stack,
    details: errorInfo.details
  };

  // Log to console (in production, you might want to use a proper logging service)
  if (errorInfo.statusCode >= 500) {
    console.error('Server Error:', logData);
  } else {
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
export const formatValidationError = (error: ValidationError): any => {
  if (!error.details) return null;

  const formattedErrors: any = {};
  
  error.details.forEach((detail: any) => {
    const field = detail.path?.join('.') || 'unknown';
    formattedErrors[field] = {
      message: detail.message,
      value: detail.context?.value,
      type: detail.type
    };
  });

  return formattedErrors;
};

// Health check error handler
export const healthCheckErrorHandler = (error: any): any => {
  return {
    status: 'error',
    timestamp: new Date().toISOString(),
    error: {
      message: error.message,
      code: error.code || 'HEALTH_CHECK_FAILED'
    }
  };
};

// Graceful shutdown handler
export const gracefulShutdown = (server: any, signal: string): void => {
  console.log(`Received ${signal}. Starting graceful shutdown...`);
  
  server.close((err: any) => {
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

// Unhandled rejection handler
export const handleUnhandledRejection = (reason: any, promise: Promise<any>): void => {
  console.error('Unhandled Promise Rejection:', {
    reason,
    promise,
    timestamp: new Date().toISOString()
  });
  
  // In production, you might want to exit the process
  if (process.env['NODE_ENV'] === 'production') {
    process.exit(1);
  }
};

// Uncaught exception handler
export const handleUncaughtException = (error: Error): void => {
  console.error('Uncaught Exception:', {
    message: error.message,
    stack: error.stack,
    timestamp: new Date().toISOString()
  });
  
  // Exit the process as the application is in an undefined state
  process.exit(1);
};
