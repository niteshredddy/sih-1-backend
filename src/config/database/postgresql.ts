import { Pool, PoolClient } from 'pg';
import { logger } from '../../utils/logger';

const pool = new Pool({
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

// Handle pool events
pool.on('connect', (client: PoolClient) => {
  logger.info('✅ PostgreSQL client connected');
});

pool.on('error', (err: Error, client: PoolClient) => {
  logger.error('Unexpected error on idle client', err);
  process.exit(-1);
});

pool.on('acquire', (client: PoolClient) => {
  logger.debug('Client acquired from pool');
});

pool.on('release', (client: PoolClient) => {
  logger.debug('Client released back to pool');
});

export const connectPostgreSQL = async (): Promise<void> => {
  try {
    // Test the connection
    const client = await pool.connect();
    await client.query('SELECT NOW()');
    client.release();
    
    logger.info('✅ PostgreSQL connected successfully');
  } catch (error) {
    logger.error('Failed to connect to PostgreSQL:', error);
    throw error;
  }
};

export const disconnectPostgreSQL = async (): Promise<void> => {
  try {
    await pool.end();
    logger.info('PostgreSQL disconnected successfully');
  } catch (error) {
    logger.error('Error disconnecting from PostgreSQL:', error);
    throw error;
  }
};

// Helper function to execute queries
export const executeQuery = async (text: string, params?: any[]): Promise<any> => {
  const start = Date.now();
  try {
    const res = await pool.query(text, params);
    const duration = Date.now() - start;
    logger.debug('Executed query', { text, duration, rows: res.rowCount });
    return res;
  } catch (error) {
    logger.error('Query execution error:', error);
    throw error;
  }
};

// Helper function to get a client from the pool
export const getClient = async (): Promise<PoolClient> => {
  return await pool.connect();
};

// Export pool for use in models
export { pool };
