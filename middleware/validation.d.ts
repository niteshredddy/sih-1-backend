import { Request, Response, NextFunction } from 'express';
import { Schema } from 'joi';
export declare const validate: (schema: {
    body?: Schema;
    query?: Schema;
    params?: Schema;
    headers?: Schema;
}) => (req: Request, res: Response, next: NextFunction) => void;
export declare const sanitizeInput: (req: Request, res: Response, next: NextFunction) => void;
export declare const validateFileUpload: (options: {
    maxSize?: number;
    allowedTypes?: string[];
    maxFiles?: number;
}) => (req: Request, res: Response, next: NextFunction) => void;
//# sourceMappingURL=validation.d.ts.map