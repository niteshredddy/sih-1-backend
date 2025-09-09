import { PoolClient } from 'pg';
declare const pool: any;
export declare const connectPostgreSQL: () => Promise<void>;
export declare const disconnectPostgreSQL: () => Promise<void>;
export declare const executeQuery: (text: string, params?: any[]) => Promise<any>;
export declare const getClient: () => Promise<PoolClient>;
export { pool };
//# sourceMappingURL=postgresql.d.ts.map