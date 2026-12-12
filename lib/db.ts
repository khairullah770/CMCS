import { Pool } from 'pg';

// Create a singleton pool instance
// In Next.js, this ensures we don't create multiple pools during development hot reloads
let pool: Pool | null = null;

const PLACEHOLDER_DB_HOSTS = new Set([
  'host',
  'your-host',
  'your_host',
  'db-host',
  'db_host',
  'hostname',
  'placeholder',
  'example.com',
]);

export function isDatabaseConfigured(): boolean {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return false;
  try {
    const parsed = new URL(connectionString);
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || PLACEHOLDER_DB_HOSTS.has(hostname)) {
      return false;
    }
    return parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:';
  } catch {
    return false;
  }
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

function shouldUseSsl(connectionString: string | undefined): boolean {
  const explicitSetting = process.env.DATABASE_SSL?.toLowerCase();

  if (explicitSetting === 'true') return true;
  if (explicitSetting === 'false') return false;
  if (!connectionString) return false;

  try {
    const hostname = new URL(connectionString).hostname.toLowerCase();
    return !['localhost', '127.0.0.1', '::1'].includes(hostname);
  } catch {
    return true;
  }
}

function getPool(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;

    if (!isDatabaseConfigured() || !connectionString) {
      pool = createMockPool();
      return pool;
    }

    try {
      pool = new Pool({
        connectionString,
        ssl: shouldUseSsl(connectionString),
        max: 20, // Maximum number of clients in the pool
        idleTimeoutMillis: 30000, // Close idle clients after 30 seconds
        connectionTimeoutMillis: 2000, // Return an error after 2 seconds if connection can't be established
      });

      // Handle pool errors
      pool.on('error', (err) => {
        console.error('Unexpected error on idle client', err);
      });
    } catch {
      pool = createMockPool();
    }
  }

  return pool;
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
