import { Pool, type PoolClient } from 'pg';
import { resolveMigrationDatabaseConfig } from '../db-config';

/**
 * Canonical rules shared conceptually with 014_employees_core.sql:
 * - Soft-deleted users (deleted_at IS NOT NULL) are NEVER recreated as active employees.
 * - users.status = 'suspended' maps to users.account_status = 'suspended' (administrative), NEVER 'locked' (security lockout).
 * - users.status = 'inactive' maps to users.account_status = 'disabled' and employees.employment_status = 'pending_hr_classification'.
 * - roles.name is NEVER assumed to be employees.designation (designation backfills as NULL and requires HR classification).
 * - employment_type preserves valid values ('full-time', 'part-time', 'contract'); missing/invalid becomes 'unclassified'.
 */
export const EMPLOYEE_ID_FORMAT_REGEX = /^CHN-[A-Z]+-[0-9]{3,}$/;
export const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const VALID_EMPLOYMENT_TYPES = new Set(['full-time', 'part-time', 'contract']);

export type LegacyAccountStatus = 'active' | 'disabled' | 'suspended';
export type BackfillEmploymentStatus = 'active' | 'suspended' | 'pending_hr_classification';

export interface ProposedEmployeeMapping {
  userId: string;
  employeeId: string;
  email: string;
  legacyUserStatus: string;
  proposedAccountStatus: LegacyAccountStatus;
  proposedEmploymentStatus: BackfillEmploymentStatus;
  proposedDesignation: null;
  proposedEmploymentType: string;
  requiresHrClassification: boolean;
  classificationReasons: string[];
}

export interface ValidationIssue {
  userId: string;
  employeeId: string | null;
  email: string | null;
  field: string;
  message: string;
}

export interface SoftDeletedUserSummary {
  userId: string;
  employeeId: string;
  email: string;
  deletedAt: string;
}

export interface EmployeeBackfillValidationReport {
  valid: boolean;
  totalActiveUsers: number;
  softDeletedUsersExcluded: SoftDeletedUserSummary[];
  blockingErrors: ValidationIssue[];
  warnings: ValidationIssue[];
  proposedMappings: ProposedEmployeeMapping[];
  hrClassificationRequiredCount: number;
}

export function mapLegacyStatusToAccountStatus(status: string | null): LegacyAccountStatus {
  const normalized = (status ?? '').trim().toLowerCase();
  if (normalized === 'inactive') return 'disabled';
  if (normalized === 'suspended') return 'suspended';
  return 'active';
}

export function mapLegacyStatusToEmploymentStatus(
  status: string | null
): BackfillEmploymentStatus {
  const normalized = (status ?? '').trim().toLowerCase();
  if (normalized === 'suspended') return 'suspended';
  if (normalized === 'inactive') return 'pending_hr_classification';
  return 'active';
}

interface RawUserRow {
  id: string;
  employee_id: string | null;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  status: string | null;
  employment_type: string | null;
  joining_date: Date | string | null;
  role_id: string | null;
  role_name: string | null;
  department_id: string | null;
  department_name: string | null;
  department_status: string | null;
  deleted_at: Date | string | null;
}

export async function validateEmployeeBackfill(
  client: PoolClient
): Promise<EmployeeBackfillValidationReport> {
  const usersTableCheck = await client.query<{ exists: boolean }>(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'users'
    ) AS exists`
  );
  if (!usersTableCheck.rows[0]?.exists) {
    throw new Error('Cannot validate employee backfill: table public.users does not exist.');
  }

  const res = await client.query<RawUserRow>(`
    SELECT
      u.id,
      u.employee_id,
      u.email,
      u.first_name,
      u.last_name,
      u.status,
      u.employment_type,
      u.joining_date,
      u.role_id,
      r.name AS role_name,
      u.department_id,
      d.name AS department_name,
      d.status AS department_status,
      u.deleted_at
    FROM users u
    LEFT JOIN roles r ON r.id = u.role_id
    LEFT JOIN departments d ON d.id = u.department_id
    ORDER BY u.created_at ASC, u.employee_id ASC
  `);

  const blockingErrors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const softDeletedUsersExcluded: SoftDeletedUserSummary[] = [];
  const proposedMappings: ProposedEmployeeMapping[] = [];

  const activeRows: RawUserRow[] = [];
  for (const row of res.rows) {
    if (row.deleted_at !== null) {
      softDeletedUsersExcluded.push({
        userId: row.id,
        employeeId: row.employee_id ?? '',
        email: row.email ?? '',
        deletedAt: new Date(row.deleted_at).toISOString(),
      });
    } else {
      activeRows.push(row);
    }
  }

  const employeeIdCounts = new Map<string, number>();
  const emailCounts = new Map<string, number>();
  for (const row of activeRows) {
    const empNorm = (row.employee_id ?? '').trim().toLowerCase();
    if (empNorm) employeeIdCounts.set(empNorm, (employeeIdCounts.get(empNorm) ?? 0) + 1);
    const emailNorm = (row.email ?? '').trim().toLowerCase();
    if (emailNorm) emailCounts.set(emailNorm, (emailCounts.get(emailNorm) ?? 0) + 1);
  }

  // Optional separation check against crew_staff (non-blocking warning)
  const crewTableCheck = await client.query<{ exists: boolean }>(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'crew_staff'
    ) AS exists`
  );
  const crewEmails = new Set<string>();
  if (crewTableCheck.rows[0]?.exists) {
    const crewRes = await client.query<{ email: string }>(
      `SELECT LOWER(TRIM(email)) AS email FROM crew_staff WHERE deleted_at IS NULL AND TRIM(email) <> ''`
    );
    for (const r of crewRes.rows) {
      if (r.email) crewEmails.add(r.email);
    }
  }

  for (const row of activeRows) {
    const empId = (row.employee_id ?? '').trim();
    const email = (row.email ?? '').trim();
    const firstName = (row.first_name ?? '').trim();
    const lastName = (row.last_name ?? '').trim();
    const legacyStatus = (row.status ?? '').trim().toLowerCase();

    if (!empId) {
      blockingErrors.push({
        userId: row.id,
        employeeId: row.employee_id,
        email: row.email,
        field: 'employee_id',
        message: 'Missing or blank users.employee_id.',
      });
    } else if (!EMPLOYEE_ID_FORMAT_REGEX.test(empId)) {
      blockingErrors.push({
        userId: row.id,
        employeeId: row.employee_id,
        email: row.email,
        field: 'employee_id',
        message: `Invalid employee_id format '${empId}' (expected ^CHN-[A-Z]+-[0-9]{3,}$).`,
      });
    } else if ((employeeIdCounts.get(empId.toLowerCase()) ?? 0) > 1) {
      blockingErrors.push({
        userId: row.id,
        employeeId: row.employee_id,
        email: row.email,
        field: 'employee_id',
        message: `Duplicate employee_id '${empId}' among active users.`,
      });
    }

    if (!email || !EMAIL_FORMAT_REGEX.test(email)) {
      blockingErrors.push({
        userId: row.id,
        employeeId: row.employee_id,
        email: row.email,
        field: 'email',
        message: `Missing or invalid users.email '${row.email ?? ''}'.`,
      });
    } else if ((emailCounts.get(email.toLowerCase()) ?? 0) > 1) {
      blockingErrors.push({
        userId: row.id,
        employeeId: row.employee_id,
        email: row.email,
        field: 'email',
        message: `Duplicate case-insensitive email '${email}' among active users.`,
      });
    } else if (crewEmails.has(email.toLowerCase())) {
      warnings.push({
        userId: row.id,
        employeeId: row.employee_id,
        email: row.email,
        field: 'crew_staff_overlap',
        message: `User email '${email}' also appears in crew_staff; verify internal employee vs external crew separation.`,
      });
    }

    if (!row.department_id || !row.department_name) {
      blockingErrors.push({
        userId: row.id,
        employeeId: row.employee_id,
        email: row.email,
        field: 'department_id',
        message: `Invalid or missing department_id reference '${row.department_id ?? ''}'.`,
      });
    } else if (row.department_status !== 'active') {
      warnings.push({
        userId: row.id,
        employeeId: row.employee_id,
        email: row.email,
        field: 'department_status',
        message: `Department '${row.department_name}' is '${row.department_status ?? 'unknown'}'.`,
      });
    }

    if (!row.role_id || !row.role_name) {
      blockingErrors.push({
        userId: row.id,
        employeeId: row.employee_id,
        email: row.email,
        field: 'role_id',
        message: `Invalid or missing role_id reference '${row.role_id ?? ''}'.`,
      });
    }

    if (!firstName) {
      blockingErrors.push({
        userId: row.id,
        employeeId: row.employee_id,
        email: row.email,
        field: 'first_name',
        message: 'Missing or blank users.first_name.',
      });
    }

    if (!lastName) {
      blockingErrors.push({
        userId: row.id,
        employeeId: row.employee_id,
        email: row.email,
        field: 'last_name',
        message: 'Missing or blank users.last_name.',
      });
    }

    if (!row.joining_date) {
      blockingErrors.push({
        userId: row.id,
        employeeId: row.employee_id,
        email: row.email,
        field: 'joining_date',
        message: 'Missing users.joining_date.',
      });
    }

    if (!['active', 'inactive', 'suspended'].includes(legacyStatus)) {
      blockingErrors.push({
        userId: row.id,
        employeeId: row.employee_id,
        email: row.email,
        field: 'status',
        message: `Unsupported legacy users.status '${row.status ?? ''}'.`,
      });
    }

    const rawEmpType = (row.employment_type ?? '').trim().toLowerCase();
    const proposedEmploymentType = VALID_EMPLOYMENT_TYPES.has(rawEmpType)
      ? rawEmpType
      : 'unclassified';

    const classificationReasons: string[] = [
      'designation is NULL (roles.name is not assumed to be actual HR job designation).',
    ];
    if (legacyStatus === 'inactive') {
      classificationReasons.push(
        "users.status='inactive' mapped to employment_status='pending_hr_classification' (account_status='disabled'); HR must classify leave/resigned/terminated."
      );
    } else if (legacyStatus === 'suspended') {
      classificationReasons.push(
        "users.status='suspended' mapped to account_status='suspended' (administrative, not 'locked') and employment_status='suspended'; confirm HR status."
      );
    }
    if (proposedEmploymentType === 'unclassified') {
      classificationReasons.push(
        `users.employment_type '${row.employment_type ?? 'NULL'}' is missing/ambiguous and mapped to 'unclassified'.`
      );
    }

    proposedMappings.push({
      userId: row.id,
      employeeId: empId,
      email,
      legacyUserStatus: legacyStatus || 'unknown',
      proposedAccountStatus: mapLegacyStatusToAccountStatus(row.status),
      proposedEmploymentStatus: mapLegacyStatusToEmploymentStatus(row.status),
      proposedDesignation: null,
      proposedEmploymentType,
      requiresHrClassification: true,
      classificationReasons,
    });
  }

  return {
    valid: blockingErrors.length === 0,
    totalActiveUsers: activeRows.length,
    softDeletedUsersExcluded,
    blockingErrors,
    warnings,
    proposedMappings,
    hrClassificationRequiredCount: proposedMappings.filter((m) => m.requiresHrClassification).length,
  };
}

export function printValidationReport(report: EmployeeBackfillValidationReport): void {
  console.log('\n📋 Employee Backfill Pre-Flight Validation Report');
  console.log(`   Verified non-deleted internal users: ${report.totalActiveUsers}`);
  console.log(`   Soft-deleted users excluded (will NOT be recreated): ${report.softDeletedUsersExcluded.length}`);
  console.log(`   Blocking validation errors: ${report.blockingErrors.length}`);
  console.log(`   Non-blocking warnings: ${report.warnings.length}`);
  console.log(`   Records flagged for HR classification: ${report.hrClassificationRequiredCount}`);

  if (report.softDeletedUsersExcluded.length > 0) {
    console.log('\n   Excluded soft-deleted users:');
    for (const u of report.softDeletedUsersExcluded) {
      console.log(`     - ${u.employeeId} (${u.email}) deleted_at=${u.deletedAt}`);
    }
  }

  if (report.blockingErrors.length > 0) {
    console.error('\n❌ Blocking errors found (migration 014 MUST NOT run until resolved):');
    for (const err of report.blockingErrors) {
      console.error(
        `     - user=${err.userId} [${err.employeeId ?? 'NO_ID'} / ${err.email ?? 'NO_EMAIL'}] ${err.field}: ${err.message}`
      );
    }
  }

  if (report.warnings.length > 0) {
    console.warn('\n⚠️  Warnings:');
    for (const warn of report.warnings) {
      console.warn(
        `     - user=${warn.userId} [${warn.employeeId ?? 'NO_ID'}] ${warn.field}: ${warn.message}`
      );
    }
  }

  if (report.proposedMappings.length > 0) {
    console.log('\n   Proposed backfill mapping preview:');
    for (const m of report.proposedMappings) {
      console.log(
        `     - ${m.employeeId} (${m.email}): legacy=${m.legacyUserStatus} -> account_status=${m.proposedAccountStatus}, employment_status=${m.proposedEmploymentStatus}, designation=NULL, employment_type=${m.proposedEmploymentType}, hr_review=${m.requiresHrClassification}`
      );
    }
  }
}

async function runCli() {
  const config = resolveMigrationDatabaseConfig();
  console.log(`🔌 Connecting via ${config.sourceEnvVar} to ${config.maskedTarget}`);
  for (const w of config.warnings) console.warn(`⚠️  ${w}`);

  const pool = new Pool({
    connectionString: config.connectionString,
    ssl: config.ssl,
    max: 1,
  });

  const client = await pool.connect();
  try {
    const report = await validateEmployeeBackfill(client);
    printValidationReport(report);
    if (!report.valid) {
      process.exitCode = 1;
    }
  } finally {
    client.release();
    await pool.end();
  }
}

const isDirectEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.replace(/\\/g, '/').endsWith('lib/migrations/validate-employee-backfill.ts');

if (isDirectEntry) {
  runCli().catch((err) => {
    console.error('❌ Employee backfill validation failed:', err);
    process.exit(1);
  });
}
