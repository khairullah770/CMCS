import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

export const PLACEHOLDER_DB_HOSTS = new Set([
  'host',
  'your-host',
  'your_host',
  'db-host',
  'db_host',
  'hostname',
  'placeholder',
  'example.com',
]);

let envLoaded = false;

/**
 * Loads `.env.local` (if present) and `.env` (if present) without overwriting
 * variables already set in `process.env`.
 */
export function loadDatabaseEnv(): void {
  if (envLoaded) return;
  envLoaded = true;

  const cwd = process.cwd();
  const envLocalPath = path.join(cwd, '.env.local');
  const envPath = path.join(cwd, '.env');

  if (fs.existsSync(envLocalPath)) {
    dotenv.config({ path: envLocalPath, override: false });
  }
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
  }
}

export function isValidDatabaseUrl(connectionString?: string): boolean {
  const trimmed = connectionString?.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || PLACEHOLDER_DB_HOSTS.has(hostname)) {
      return false;
    }
    return parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:';
  } catch {
    return false;
  }
}

export function resolveDatabaseSslConfig(
  connectionString?: string
): boolean | { rejectUnauthorized: false } {
  const explicitSetting = process.env.DATABASE_SSL?.trim().toLowerCase();

  if (explicitSetting === 'false' || explicitSetting === 'disable') return false;
  if (explicitSetting === 'no-verify') return { rejectUnauthorized: false };
  if (explicitSetting === 'true' || explicitSetting === 'require') return true;
  if (!connectionString) return false;

  try {
    const hostname = new URL(connectionString).hostname.toLowerCase();
    return !['localhost', '127.0.0.1', '::1'].includes(hostname);
  } catch {
    return true;
  }
}

export function maskDatabaseUrl(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    const dbName = parsed.pathname.replace(/^\//, '') || '(default)';
    const portPart = parsed.port ? `:${parsed.port}` : '';
    return `${parsed.protocol}//${parsed.hostname}${portPart}/${dbName}`;
  } catch {
    return '(invalid-url)';
  }
}

export function looksLikePooledConnection(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    return (
      host.includes('-pooler') ||
      host.includes('pooler.') ||
      parsed.port === '6543' ||
      parsed.searchParams.get('pgbouncer') === 'true'
    );
  } catch {
    return false;
  }
}

export interface MigrationDbConfig {
  connectionString: string;
  sourceEnvVar: 'DATABASE_URL_UNPOOLED' | 'DATABASE_URL';
  ssl: boolean | { rejectUnauthorized: false };
  maskedTarget: string;
  warnings: string[];
}

/**
 * Resolves a real PostgreSQL connection for migrations and CLI verification.
 * Prefers `DATABASE_URL_UNPOOLED` and NEVER falls back to a mock pool or placeholder URL.
 */
export function resolveMigrationDatabaseConfig(): MigrationDbConfig {
  loadDatabaseEnv();

  const unpooled = process.env.DATABASE_URL_UNPOOLED?.trim();
  const pooled = process.env.DATABASE_URL?.trim();

  if (unpooled && !isValidDatabaseUrl(unpooled)) {
    throw new Error(
      'DATABASE_URL_UNPOOLED is set but invalid or uses a placeholder host. Refusing to run against an uncertain target.'
    );
  }

  let connectionString: string | undefined;
  let sourceEnvVar: 'DATABASE_URL_UNPOOLED' | 'DATABASE_URL';
  const warnings: string[] = [];

  if (unpooled) {
    connectionString = unpooled;
    sourceEnvVar = 'DATABASE_URL_UNPOOLED';
  } else if (pooled && isValidDatabaseUrl(pooled)) {
    connectionString = pooled;
    sourceEnvVar = 'DATABASE_URL';
    if (looksLikePooledConnection(pooled)) {
      warnings.push(
        'DATABASE_URL_UNPOOLED is not set and DATABASE_URL appears pooled. Direct/unpooled connections are strongly recommended for transactional DDL migrations.'
      );
    }
  } else {
    throw new Error(
      'No valid DATABASE_URL_UNPOOLED or DATABASE_URL found (missing, malformed, or placeholder host). Migrations never fall back to a mock pool.'
    );
  }

  return {
    connectionString,
    sourceEnvVar,
    ssl: resolveDatabaseSslConfig(connectionString),
    maskedTarget: maskDatabaseUrl(connectionString),
    warnings,
  };
}
