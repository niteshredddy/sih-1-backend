"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pool = exports.getClient = exports.executeQuery = exports.disconnectPostgreSQL = exports.connectPostgreSQL = void 0;
const pg_1 = require("pg");
const logger_1 = require("../../utils/logger");
const pool = new pg_1.Pool({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432'),
    database: process.env.POSTGRES_DB || 'career_education_db',
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || 'secure_password_123',
    max: 20, // Maximum number of clients in the pool
    idleTimeoutMillis: 30000, // Close idle clients after 30 seconds
    connectionTimeoutMillis: 2000, // Return an error after 2 seconds if connection could not be established
    maxUses: 7500, // Close (and replace) a connection after it has been used 7500 times
});
exports.pool = pool;
// Handle pool events
pool.on('connect', (client) => {
    logger_1.logger.info('✅ PostgreSQL client connected');
});
pool.on('error', (err, client) => {
    logger_1.logger.error('Unexpected error on idle client', err);
    process.exit(-1);
});
pool.on('acquire', (client) => {
    logger_1.logger.debug('Client acquired from pool');
});
pool.on('release', (client) => {
    logger_1.logger.debug('Client released back to pool');
});
const connectPostgreSQL = async () => {
    try {
        // Test the connection
        const client = await pool.connect();
        await client.query('SELECT NOW()');
        client.release();
        logger_1.logger.info('✅ PostgreSQL connected successfully');
    }
    catch (error) {
        logger_1.logger.error('Failed to connect to PostgreSQL:', error);
        throw error;
    }
};
exports.connectPostgreSQL = connectPostgreSQL;
const disconnectPostgreSQL = async () => {
    try {
        await pool.end();
        logger_1.logger.info('PostgreSQL disconnected successfully');
    }
    catch (error) {
        logger_1.logger.error('Error disconnecting from PostgreSQL:', error);
        throw error;
    }
};
exports.disconnectPostgreSQL = disconnectPostgreSQL;
// Helper function to execute queries
const executeQuery = async (text, params) => {
    const start = Date.now();
    try {
        const res = await pool.query(text, params);
        const duration = Date.now() - start;
        logger_1.logger.debug('Executed query', { text, duration, rows: res.rowCount });
        return res;
    }
    catch (error) {
        logger_1.logger.error('Query execution error:', error);
        throw error;
    }
};
exports.executeQuery = executeQuery;
// Helper function to get a client from the pool
const getClient = async () => {
    return await pool.connect();
};
exports.getClient = getClient;
//# sourceMappingURL=postgresql.js.map