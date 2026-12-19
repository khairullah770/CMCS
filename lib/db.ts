import { Pool } from 'pg';
import { isValidDatabaseUrl, resolveDatabaseSslConfig } from './db-config';

const globalForDb = globalThis as typeof globalThis & {
  __cmcsPgPool?: Pool;
};

export function isDatabaseConfigured(): boolean {
  return isValidDatabaseUrl(process.env.DATABASE_URL);
}

function createMockPool(): Pool {
  console.warn('[AI Studio] DB not connected — mock active');
  const emptyResult = { rows: [], rowCount: 0, command: '', oid: 0, fields: [] };
  const mockClient = {
    query: async () => emptyResult,
    release: () => {},
  };
  return {
    query: async () => emptyResult,
    connect: async () => mockClient,
    on: () => {},
  } as unknown as Pool;
}

function getPool(): Pool {
  if (!globalForDb.__cmcsPgPool) {
    const connectionString = process.env.DATABASE_URL?.trim();

    if (!isDatabaseConfigured() || !connectionString) {
      globalForDb.__cmcsPgPool = createMockPool();
      return globalForDb.__cmcsPgPool;
    }

    const parsedTimeout = Number(process.env.DATABASE_CONNECT_TIMEOUT_MS);
    const connectionTimeoutMillis =
      Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 5000;

    try {
      const createdPool = new Pool({
        connectionString,
        ssl: resolveDatabaseSslConfig(connectionString),
        max: 20, // Maximum number of clients in the pool
        idleTimeoutMillis: 30000, // Close idle clients after 30 seconds
        connectionTimeoutMillis,
      });

      // Handle pool errors
      createdPool.on('error', (err) => {
        console.error('Unexpected error on idle client', err);
      });

      globalForDb.__cmcsPgPool = createdPool;
    } catch {
      globalForDb.__cmcsPgPool = createMockPool();
    }
  }

  return globalForDb.__cmcsPgPool;
}

// Export the pool getter
export const db = getPool();

// Helper function for queries
export async function query<T = any>(text: string, params?: any[]): Promise<T[]> {
  const client = await db.connect();
  try {
    const result = await client.query(text, params);
    return result.rows;
  } finally {
    client.release();
  }
}

export async function checkDatabaseHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  error?: string;
}> {
  if (!isDatabaseConfigured()) {
    return {
      configured: false,
      connected: false,
      error: 'DATABASE_URL is missing or uses a placeholder host.',
    };
  }
  try {
    const client = await db.connect();
    try {
      await client.query('SELECT 1');
      return { configured: true, connected: true };
    } finally {
      client.release();
    }
  } catch (err) {
    return {
      configured: true,
      connected: false,
      error: err instanceof Error ? err.message : 'Unknown database connection error',
    };
  }
}
