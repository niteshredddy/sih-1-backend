import { Request, Response, NextFunction } from 'express';
import { ValidationError } from 'joi';
export interface AppError extends Error {
    statusCode?: number;
    code?: string;
    isOperational?: boolean;
    details?: any;
}
export declare class CustomError extends Error implements AppError {
    statusCode: number;
    code: string;
    isOperational: boolean;
    details?: any;
    constructor(message: string, statusCode?: number, code?: string, isOperational?: boolean, details?: any);
}
export declare class ValidationError extends CustomError {
    constructor(message: string, details?: any);
}
export declare class NotFoundError extends CustomError {
    constructor(resource: string, id?: string);
}
export declare class UnauthorizedError extends CustomError {
    constructor(message?: string);
}
export declare class ForbiddenError extends CustomError {
    constructor(message?: string);
}
export declare class ConflictError extends CustomError {
    constructor(message: string, details?: any);
}
export declare class RateLimitError extends CustomError {
    constructor(message?: string);
}
export declare class ExternalServiceError extends CustomError {
    constructor(service: string, message?: string);
}
export declare class DatabaseError extends CustomError {
    constructor(operation: string, details?: any);
}
export declare const errorHandler: (error: AppError, req: Request, res: Response, next: NextFunction) => void;
export declare const asyncHandler: (fn: Function) => (req: Request, res: Response, next: NextFunction) => void;
export declare const notFoundHandler: (req: Request, res: Response, next: NextFunction) => void;
export declare const formatValidationError: (error: ValidationError) => any;
export declare const healthCheckErrorHandler: (error: any) => any;
export declare const gracefulShutdown: (server: any, signal: string) => void;
export declare const handleUnhandledRejection: (reason: any, promise: Promise<any>) => void;
export declare const handleUncaughtException: (error: Error) => void;
//# sourceMappingURL=errorHandler.d.ts.map