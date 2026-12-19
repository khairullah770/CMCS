import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Pool, type PoolClient } from 'pg';
import { resolveMigrationDatabaseConfig } from '../db-config';
import {
  BASELINE_VERIFICATION_STATEMENT,
  HISTORICAL_BASELINE_FILENAMES,
  verifyHistoricalBaseline,
  type BaselineVerificationReport,
} from './baseline-verifier';
import {
  printValidationReport,
  validateEmployeeBackfill,
} from './validate-employee-backfill';

type RunnerMode =
  | 'migrate'
  | 'status'
  | 'verify-baseline'
  | 'baseline-existing'
  | 'validate-backfill';

interface MigrationFile {
  filename: string;
  prefixNum: number;
  fullPath: string;
  sql: string;
  checksum: string;
}

const TRANSACTION_INCOMPATIBLE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'CREATE/DROP/REINDEX CONCURRENTLY', regex: /\b(?:CREATE|DROP|REINDEX)\s+(?:UNIQUE\s+)?INDEX\s+CONCURRENTLY\b/i },
  { label: 'VACUUM', regex: /^\s*VACUUM\b/im },
  { label: 'ALTER TYPE ... ADD VALUE', regex: /\bALTER\s+TYPE\b[\s\S]*?\bADD\s+VALUE\b/i },
  { label: 'Explicit BEGIN/COMMIT/ROLLBACK statement', regex: /^\s*(?:BEGIN|COMMIT|ROLLBACK)\s*;/im },
];

function parseRunnerMode(argv: string[]): RunnerMode {
  const args = new Set(argv.slice(2));
  if (args.has('--verify-baseline')) return 'verify-baseline';
  if (args.has('--baseline-existing')) return 'baseline-existing';
  if (args.has('--validate-backfill')) return 'validate-backfill';
  if (args.has('--status')) return 'status';
  return 'migrate';
}

function computeChecksum(sql: string): string {
  const normalized = sql.replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function checkTransactionCompatibility(file: MigrationFile): void {
  for (const rule of TRANSACTION_INCOMPATIBLE_PATTERNS) {
    if (rule.regex.test(file.sql)) {
      throw new Error(
        `Migration ${file.filename} contains '${rule.label}', which is incompatible with single-transaction execution.`
      );
    }
  }
}

function loadMigrationFiles(): MigrationFile[] {
  const migrationsDir = path.join(process.cwd(), 'lib', 'migrations');
  const filenames = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => {
      const aMatch = /^(\d+)_/.exec(a);
      const bMatch = /^(\d+)_/.exec(b);
      const aNum = aMatch ? Number(aMatch[1]) : Number.MAX_SAFE_INTEGER;
      const bNum = bMatch ? Number(bMatch[1]) : Number.MAX_SAFE_INTEGER;
      if (aNum !== bNum) return aNum - bNum;
      return a.localeCompare(b);
    });

  const seenModernPrefixes = new Map<number, string>();
  const files: MigrationFile[] = [];

  for (const filename of filenames) {
    const match = /^(\d+)_/.exec(filename);
    if (!match) {
      throw new Error(`Invalid migration filename '${filename}': must start with numeric prefix (e.g. 013_name.sql).`);
    }
    const prefixNum = Number(match[1]);
    if (prefixNum >= 13) {
      const prev = seenModernPrefixes.get(prefixNum);
      if (prev) {
        throw new Error(
          `Duplicate migration prefix ${String(prefixNum).padStart(3, '0')} found in '${prev}' and '${filename}'. All migrations >= 013 must have unique numeric prefixes.`
        );
      }
      seenModernPrefixes.set(prefixNum, filename);
    }

    const fullPath = path.join(migrationsDir, filename);
    const sql = fs.readFileSync(fullPath, 'utf8');
    const file: MigrationFile = {
      filename,
      prefixNum,
      fullPath,
      sql,
      checksum: computeChecksum(sql),
    };
    checkTransactionCompatibility(file);
    files.push(file);
  }

  return files;
}

async function ensureSchemaMigrationsTable(client: PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id SERIAL PRIMARY KEY,
      filename VARCHAR(255) UNIQUE NOT NULL,
      checksum VARCHAR(64) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

async function getAppliedMigrations(
  client: PoolClient
): Promise<Map<string, { checksum: string; appliedAt: string }>> {
  const res = await client.query<{
    filename: string;
    checksum: string;
    applied_at: Date | string;
  }>(`SELECT filename, checksum, applied_at FROM schema_migrations ORDER BY id ASC`);

  const map = new Map<string, { checksum: string; appliedAt: string }>();
  for (const row of res.rows) {
    map.set(row.filename, {
      checksum: row.checksum,
      appliedAt: new Date(row.applied_at).toISOString(),
    });
  }
  return map;
}

async function getNonTrackingPublicTables(client: PoolClient): Promise<string[]> {
  const res = await client.query<{ table_name: string }>(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_type = 'BASE TABLE'
       AND table_name <> 'schema_migrations'
     ORDER BY table_name`
  );
  return res.rows.map((r) => r.table_name);
}

function printBaselineReport(report: BaselineVerificationReport): void {
  console.log('\n🔎 Historical Schema Baseline Verification Report');
  console.log(`   Target database: ${report.targetDatabase}`);
  console.log(`   Notice: ${report.statement}\n`);

  for (const check of report.checks) {
    const badge = check.status === 'pass' ? '✅ PASS' : check.status === 'info' ? 'ℹ️  INFO' : '❌ FAIL';
    console.log(`   ${badge}  ${check.filename} — ${check.summary}`);
    for (const note of check.notes) {
      console.log(`          • ${note}`);
    }
    for (const issue of check.missingOrMismatched) {
      console.error(`          ✖ ${issue}`);
    }
  }

  if (report.passed) {
    console.log(`\n✅ ${BASELINE_VERIFICATION_STATEMENT}`);
  } else {
    console.error(
      `\n❌ Baseline verification FAILED (${report.failedMigrations.length} migration check(s) incomplete or inconsistent): ${report.failedMigrations.join(', ')}`
    );
  }
}

async function run() {
  const mode = parseRunnerMode(process.argv);
  const config = resolveMigrationDatabaseConfig();

  console.log(`🔌 Connecting via ${config.sourceEnvVar} to ${config.maskedTarget}`);
  for (const warning of config.warnings) {
    console.warn(`⚠️  ${warning}`);
  }

  const migrationFiles = loadMigrationFiles();

  const pool = new Pool({
    connectionString: config.connectionString,
    ssl: config.ssl,
    max: 1, // Single connection strictly used for BEGIN -> SQL -> schema_migrations -> COMMIT
  });

  const client = await pool.connect();

  try {
    const identityRes = await client.query<{ db: string; usr: string; ver: string }>(
      `SELECT current_database() AS db, current_user AS usr, version() AS ver`
    );
    const dbName = identityRes.rows[0]?.db ?? 'unknown';
    console.log(`🗄️  Connected to database='${dbName}' as user='${identityRes.rows[0]?.usr}'`);

    if (mode === 'validate-backfill') {
      const validation = await validateEmployeeBackfill(client);
      printValidationReport(validation);
      if (!validation.valid) {
        process.exitCode = 1;
      }
      return;
    }

    if (mode === 'verify-baseline') {
      const report = await verifyHistoricalBaseline(client, dbName);
      printBaselineReport(report);
      if (!report.passed) {
        process.exitCode = 1;
      }
      return;
    }

    await ensureSchemaMigrationsTable(client);
    const applied = await getAppliedMigrations(client);

    if (mode === 'status') {
      console.log(`\n📊 Migration Status (${applied.size} applied / ${migrationFiles.length} on disk):`);
      for (const file of migrationFiles) {
        const rec = applied.get(file.filename);
        if (!rec) {
          console.log(`   ⏳ PENDING   ${file.filename}`);
        } else if (rec.checksum !== file.checksum) {
          console.error(
            `   ❌ MISMATCH  ${file.filename} (applied=${rec.checksum.slice(0, 12)}..., disk=${file.checksum.slice(0, 12)}...)`
          );
          process.exitCode = 1;
        } else {
          console.log(`   ✅ APPLIED   ${file.filename} (${rec.appliedAt})`);
        }
      }
      return;
    }

    if (mode === 'baseline-existing') {
      if (applied.size > 0) {
        console.log(
          `\nℹ️  schema_migrations already contains ${applied.size} record(s). Refusing duplicate baseline.`
        );
        process.exitCode = 1;
        return;
      }

      const report = await verifyHistoricalBaseline(client, dbName);
      printBaselineReport(report);
      if (!report.passed) {
        console.error(
          '\n❌ Aborting --baseline-existing: database schema is incomplete or inconsistent. No records were written to schema_migrations.'
        );
        process.exitCode = 1;
        return;
      }

      const baselineSet = new Set<string>(HISTORICAL_BASELINE_FILENAMES);
      const baselineFiles = migrationFiles.filter((f) => baselineSet.has(f.filename));
      if (baselineFiles.length !== HISTORICAL_BASELINE_FILENAMES.length) {
        throw new Error(
          `Expected ${HISTORICAL_BASELINE_FILENAMES.length} historical baseline files on disk, found ${baselineFiles.length}.`
        );
      }

      await client.query('BEGIN');
      try {
        for (const file of baselineFiles) {
          await client.query(
            `INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)`,
            [file.filename, file.checksum]
          );
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }

      console.log(
        `\n📌 Recorded ${baselineFiles.length} historical migrations (001–012) into schema_migrations.`
      );
      console.log(`   ${BASELINE_VERIFICATION_STATEMENT}`);
      return;
    }

    // Default mode: 'migrate'
    // Safety guard: never automatically baseline or blindly re-run 001–012 on an unbaselined non-empty database.
    if (applied.size === 0) {
      const existingTables = await getNonTrackingPublicTables(client);
      if (existingTables.length > 0) {
        throw new Error(
          `Database '${dbName}' already contains ${existingTables.length} table(s) (${existingTables.slice(0, 6).join(', ')}${existingTables.length > 6 ? ', ...' : ''}) but schema_migrations is empty. Refusing automatic baseline or re-execution of 001–012. Run 'npm run db:verify-baseline' first to inspect schema state.`
        );
      }
    }

    // Verify checksum integrity for all previously applied migrations before running anything new
    for (const file of migrationFiles) {
      const rec = applied.get(file.filename);
      if (rec && rec.checksum !== file.checksum) {
        throw new Error(
          `Checksum mismatch for already-applied migration '${file.filename}'. Applied=${rec.checksum}, Disk=${file.checksum}. Aborting safely.`
        );
      }
    }

    const pending = migrationFiles.filter((file) => !applied.has(file.filename));
    if (pending.length === 0) {
      console.log('\n✅ All migrations are already applied. Nothing to execute.');
      return;
    }

    console.log(`\n🔄 Pending migrations to execute (${pending.length}): ${pending.map((p) => p.filename).join(', ')}\n`);

    for (const file of pending) {
      if (file.filename === '014_employees_core.sql') {
        const validation = await validateEmployeeBackfill(client);
        printValidationReport(validation);
        if (!validation.valid) {
          throw new Error(
            `Aborting before ${file.filename}: employee backfill pre-flight validation failed with ${validation.blockingErrors.length} blocking error(s).`
          );
        }
      }

      console.log(`📄 Applying ${file.filename} (sha256=${file.checksum.slice(0, 12)}...)`);
      await client.query('BEGIN');
      try {
        await client.query(file.sql);
        await client.query(
          `INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)`,
          [file.filename, file.checksum]
        );
        await client.query('COMMIT');
        console.log(`✅ Committed ${file.filename}\n`);
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`❌ Rolled back ${file.filename} due to error.`);
        throw err;
      }
    }

    console.log('🎉 All pending migrations committed successfully.');
  } finally {
    client.release();
    await pool.end();
  }
}

run()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n💥 Migration runner aborted:', error instanceof Error ? error.message : error);
    process.exit(1);
  });
