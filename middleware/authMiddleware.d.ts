import { Request, Response, NextFunction } from 'express';
import { Redis } from 'ioredis';
import { User, UserRole } from '../types/auth';
import { SessionService } from '../services/sessionService';
import { RBACService } from '../services/rbacService';
import { AuditService } from '../services/auditService';
declare global {
    namespace Express {
        interface Request {
            user?: User;
            sessionId?: string;
            permissions?: string[];
        }
    }
}
export declare class AuthMiddleware {
    private redis;
    private sessionService;
    private rbacService;
    private auditService;
    constructor(redis: Redis, sessionService: SessionService, rbacService: RBACService, auditService: AuditService);
    /**
     * Verify JWT token and authenticate user
     */
    authenticate: (req: Request, res: Response, next: NextFunction) => Promise<Response<any, Record<string, any>> | undefined>;
    /**
     * Optional authentication - doesn't fail if no token provided
     */
    optionalAuth: (req: Request, res: Response, next: NextFunction) => Promise<void | Response<any, Record<string, any>>>;
    /**
     * Require specific role
     */
    requireRole: (roles: UserRole | UserRole[]) => (req: Request, res: Response, next: NextFunction) => Promise<Response<any, Record<string, any>> | undefined>;
    /**
     * Require specific permission
     */
    requirePermission: (resource: string, action: string, conditions?: Record<string, any>) => (req: Request, res: Response, next: NextFunction) => Promise<Response<any, Record<string, any>> | undefined>;
    /**
     * Require MFA verification
     */
    requireMFA: (req: Request, res: Response, next: NextFunction) => Promise<Response<any, Record<string, any>> | undefined>;
    /**
     * Require email verification
     */
    requireEmailVerification: (req: Request, res: Response, next: NextFunction) => Promise<Response<any, Record<string, any>> | undefined>;
    /**
     * Require Aadhaar verification
     */
    requireAadhaarVerification: (req: Request, res: Response, next: NextFunction) => Promise<Response<any, Record<string, any>> | undefined>;
    /**
     * Check if user owns the resource
     */
    requireOwnership: (userIdParam?: string) => (req: Request, res: Response, next: NextFunction) => Promise<Response<any, Record<string, any>> | undefined>;
    /**
     * Rate limiting check
     */
    checkRateLimit: (type?: "general" | "sensitive") => (req: Request, res: Response, next: NextFunction) => Promise<Response<any, Record<string, any>> | undefined>;
    /**
     * Security headers middleware
     */
    securityHeaders: (req: Request, res: Response, next: NextFunction) => void;
    /**
     * Extract conditions from request for permission checking
     */
    private extractConditionsFromRequest;
    /**
     * Get client IP address
     */
    private getClientIP;
    private findUserById;
}
//# sourceMappingURL=authMiddleware.d.ts.map