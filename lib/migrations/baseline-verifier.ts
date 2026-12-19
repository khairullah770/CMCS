import type { PoolClient } from 'pg';

export const BASELINE_VERIFICATION_STATEMENT =
  'Verified schema baseline — historical execution history unavailable.';

export const HISTORICAL_BASELINE_FILENAMES = [
  '001_initial_schema.sql',
  '002_seed_data.sql',
  '003_update_users.sql',
  '004_fix_refresh_token_length.sql',
  '005_client_management.sql',
  '006_equipment_management.sql',
  '007_chinar_services.sql',
  '008_crew_management.sql',
  '009_projects_management.sql',
  '010_finance_payables.sql',
  '010_project_rest_period.sql',
  '011_operational_tasks.sql',
  '012_project_flexible_costs.sql',
] as const;

export interface MigrationBaselineCheckResult {
  filename: string;
  status: 'pass' | 'fail' | 'info';
  summary: string;
  missingOrMismatched: string[];
  notes: string[];
}

export interface BaselineVerificationReport {
  passed: boolean;
  statement: string;
  targetDatabase: string;
  checks: MigrationBaselineCheckResult[];
  failedMigrations: string[];
  informationalNotes: string[];
}

async function getExistingTables(client: PoolClient): Promise<Set<string>> {
  const res = await client.query<{ table_name: string }>(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
  );
  return new Set(res.rows.map((r) => r.table_name));
}

async function getTableColumns(
  client: PoolClient
): Promise<Map<string, Map<string, { dataType: string; isNullable: string }>>> {
  const res = await client.query<{
    table_name: string;
    column_name: string;
    data_type: string;
    is_nullable: string;
  }>(
    `SELECT table_name, column_name, data_type, is_nullable
     FROM information_schema.columns
     WHERE table_schema = 'public'`
  );
  const map = new Map<string, Map<string, { dataType: string; isNullable: string }>>();
  for (const row of res.rows) {
    let cols = map.get(row.table_name);
    if (!cols) {
      cols = new Map();
      map.set(row.table_name, cols);
    }
    cols.set(row.column_name, {
      dataType: row.data_type.toLowerCase(),
      isNullable: row.is_nullable,
    });
  }
  return map;
}

async function getExistingIndexes(client: PoolClient): Promise<Set<string>> {
  const res = await client.query<{ indexname: string }>(
    `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`
  );
  return new Set(res.rows.map((r) => r.indexname));
}

async function getExistingSequences(client: PoolClient): Promise<Set<string>> {
  const res = await client.query<{ sequence_name: string }>(
    `SELECT sequence_name FROM information_schema.sequences WHERE sequence_schema = 'public'`
  );
  return new Set(res.rows.map((r) => r.sequence_name));
}

async function getExistingFunctions(client: PoolClient): Promise<Set<string>> {
  const res = await client.query<{ proname: string }>(
    `SELECT p.proname
     FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'`
  );
  return new Set(res.rows.map((r) => r.proname));
}

async function getConstraintDefinition(
  client: PoolClient,
  tableName: string,
  constraintName: string
): Promise<string | null> {
  const res = await client.query<{ def: string }>(
    `SELECT pg_get_constraintdef(c.oid) AS def
     FROM pg_constraint c
     JOIN pg_class t ON t.oid = c.conrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public'
       AND t.relname = $1
       AND c.conname = $2`,
    [tableName, constraintName]
  );
  return res.rows[0]?.def ?? null;
}

function checkTablesAndColumns(
  tables: Set<string>,
  columns: Map<string, Map<string, { dataType: string; isNullable: string }>>,
  expected: Record<string, string[]>
): string[] {
  const missing: string[] = [];
  for (const [table, cols] of Object.entries(expected)) {
    if (!tables.has(table)) {
      missing.push(`Missing table: ${table}`);
      continue;
    }
    const existingCols = columns.get(table);
    for (const col of cols) {
      if (!existingCols?.has(col)) {
        missing.push(`Missing column: ${table}.${col}`);
      }
    }
  }
  return missing;
}

export async function verifyHistoricalBaseline(
  client: PoolClient,
  targetDatabase: string
): Promise<BaselineVerificationReport> {
  const [tables, columns, indexes, sequences, functions] = await Promise.all([
    getExistingTables(client),
    getTableColumns(client),
    getExistingIndexes(client),
    getExistingSequences(client),
    getExistingFunctions(client),
  ]);

  const checks: MigrationBaselineCheckResult[] = [];
  const informationalNotes: string[] = [BASELINE_VERIFICATION_STATEMENT];

  // 001_initial_schema.sql
  {
    const missing = checkTablesAndColumns(tables, columns, {
      roles: ['id', 'name', 'is_system_role'],
      departments: ['id', 'name', 'code', 'head_user_id', 'status'],
      users: [
        'id',
        'employee_id',
        'email',
        'password_hash',
        'first_name',
        'last_name',
        'full_name',
        'role_id',
        'department_id',
        'status',
        'joining_date',
        'employment_type',
        'deleted_at',
      ],
      permissions: ['id', 'name', 'category'],
      role_permissions: ['role_id', 'permission_id'],
      user_sessions: ['id', 'user_id', 'refresh_token', 'expires_at'],
      audit_logs: ['id', 'actor_user_id', 'action', 'severity', 'created_at'],
    });
    if (!functions.has('update_updated_at_column')) {
      missing.push('Missing function: update_updated_at_column()');
    }
    const empConstraint = tables.has('users')
      ? await getConstraintDefinition(client, 'users', 'employee_id_format')
      : null;
    if (tables.has('users') && !empConstraint) {
      missing.push('Missing constraint: users.employee_id_format');
    }
    checks.push({
      filename: '001_initial_schema.sql',
      status: missing.length === 0 ? 'pass' : 'fail',
      summary:
        missing.length === 0
          ? 'All 7 auth/RBAC tables, columns, employee_id_format constraint, and trigger function present.'
          : 'Core schema from 001_initial_schema.sql is incomplete.',
      missingOrMismatched: missing,
      notes: [],
    });
  }

  // 002_seed_data.sql (Production-safe: allows additional roles/departments/permissions and custom head_user_id/users)
  {
    const missing: string[] = [];
    const notes: string[] = [];
    if (!tables.has('roles') || !tables.has('departments') || !tables.has('permissions')) {
      missing.push('Required RBAC tables (roles, departments, permissions) missing.');
    } else {
      const countsRes = await client.query<{
        roles_count: string;
        depts_count: string;
        perms_count: string;
        users_count: string;
      }>(`
        SELECT
          (SELECT COUNT(*) FROM roles) AS roles_count,
          (SELECT COUNT(*) FROM departments) AS depts_count,
          (SELECT COUNT(*) FROM permissions) AS perms_count,
          (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL) AS users_count
      `);
      const counts = countsRes.rows[0];
      if (Number(counts.roles_count) < 1) missing.push('roles table is empty (expected seeded roles).');
      if (Number(counts.depts_count) < 1) missing.push('departments table is empty (expected seeded departments).');
      if (Number(counts.perms_count) < 1) missing.push('permissions table is empty (expected seeded permissions).');

      // Check core system role existence as a subset (additional production roles are allowed)
      const coreRolesRes = await client.query<{ name: string }>(
        `SELECT name FROM roles WHERE name = ANY($1::text[])`,
        [['CEO / Founder Manager', 'Head of Operations', 'System Administrator', 'Employee']]
      );
      const foundCoreRoles = new Set(coreRolesRes.rows.map((r) => r.name));
      for (const reqRole of ['CEO / Founder Manager', 'Head of Operations', 'System Administrator', 'Employee']) {
        if (!foundCoreRoles.has(reqRole)) {
          missing.push(`Missing core system role: ${reqRole}`);
        }
      }
      notes.push(
        `Production-safe seed check: roles=${counts.roles_count}, departments=${counts.depts_count}, permissions=${counts.perms_count}, active_users=${counts.users_count}. Additional roles/departments/permissions and customized department heads are preserved.`
      );
    }
    checks.push({
      filename: '002_seed_data.sql',
      status: missing.length === 0 ? 'pass' : 'fail',
      summary:
        missing.length === 0
          ? 'Core RBAC tables populated with required baseline system roles (extra production records allowed).'
          : 'Seed verification failed for 002_seed_data.sql.',
      missingOrMismatched: missing,
      notes,
    });
  }

  // 003_update_users.sql (Strictly informational: zero-row UPDATE cannot prove historical execution)
  {
    const notes: string[] = [
      'Informational only: 003_update_users.sql only updated @demo.chinar.tv emails; a database seeded directly by 002_seed_data.sql (@chinar.tv) leaves 003 indistinguishable from a zero-row UPDATE.',
    ];
    if (tables.has('users')) {
      const demoRes = await client.query<{ count: string }>(
        `SELECT COUNT(*) AS count FROM users WHERE email ILIKE '%@demo.chinar.tv'`
      );
      const demoCount = Number(demoRes.rows[0]?.count ?? 0);
      if (demoCount > 0) {
        notes.push(
          `Informational notice: ${demoCount} user row(s) currently have @demo.chinar.tv emails.`
        );
      } else {
        notes.push('Informational check: 0 @demo.chinar.tv emails currently present in users.');
      }
    }
    checks.push({
      filename: '003_update_users.sql',
      status: 'info',
      summary: 'Informational only — current state cannot prove whether 003 ran when 0 rows matched.',
      missingOrMismatched: [],
      notes,
    });
  }

  // 004_fix_refresh_token_length.sql
  {
    const missing: string[] = [];
    const colInfo = columns.get('user_sessions')?.get('refresh_token');
    if (!colInfo) {
      missing.push('Missing column: user_sessions.refresh_token');
    } else if (colInfo.dataType !== 'text') {
      missing.push(
        `Column type mismatch: user_sessions.refresh_token is '${colInfo.dataType}' (expected 'text' from 004_fix_refresh_token_length.sql).`
      );
    }
    checks.push({
      filename: '004_fix_refresh_token_length.sql',
      status: missing.length === 0 ? 'pass' : 'fail',
      summary:
        missing.length === 0
          ? 'user_sessions.refresh_token is TEXT.'
          : 'user_sessions.refresh_token is not widened to TEXT.',
      missingOrMismatched: missing,
      notes: [],
    });
  }

  // 005_client_management.sql
  {
    const missing = checkTablesAndColumns(tables, columns, {
      clients: ['id', 'client_id', 'name', 'client_type', 'deleted_at'],
      project_clients: ['project_id', 'client_id'],
    });
    if (!sequences.has('client_id_sequence')) missing.push('Missing sequence: client_id_sequence');
    if (!indexes.has('clients_name_unique')) missing.push('Missing index: clients_name_unique');
    if (!indexes.has('clients_email_unique')) missing.push('Missing index: clients_email_unique');
    checks.push({
      filename: '005_client_management.sql',
      status: missing.length === 0 ? 'pass' : 'fail',
      summary:
        missing.length === 0
          ? 'Client tables, sequence, and unique indexes present.'
          : 'Client management schema from 005_client_management.sql is incomplete.',
      missingOrMismatched: missing,
      notes: [],
    });
  }

  // 006_equipment_management.sql
  {
    const missing = checkTablesAndColumns(tables, columns, {
      equipment_categories: ['id', 'name', 'is_ob_van'],
      internal_equipment: ['id', 'equipment_code', 'name', 'status', 'deleted_at'],
      ob_van_installed_equipment: ['id', 'ob_van_id', 'name'],
      equipment_kits: ['id', 'kit_code', 'name'],
      equipment_kit_items: ['id', 'kit_id', 'internal_equipment_id'],
      equipment_suppliers: ['id', 'supplier_code', 'name', 'country', 'image_url'],
      supplier_equipment_catalog: ['id', 'supplier_id', 'name', 'daily_rental_rate'],
      external_equipment_rentals: ['id', 'rental_code', 'supplier_id', 'total_rental_expense'],
      rental_payments: ['id', 'rental_id', 'amount', 'payment_type'],
      equipment_bookings: ['id', 'booking_code', 'allocation_type', 'usage_start_date', 'usage_end_date'],
      equipment_maintenance: ['id', 'maintenance_code', 'internal_equipment_id', 'status'],
      equipment_audit_logs: ['id', 'entity_type', 'action'],
    });
    checks.push({
      filename: '006_equipment_management.sql',
      status: missing.length === 0 ? 'pass' : 'fail',
      summary:
        missing.length === 0
          ? 'All 12 equipment & supplier tables and additive columns present.'
          : 'Equipment management schema from 006_equipment_management.sql is incomplete.',
      missingOrMismatched: missing,
      notes: [],
    });
  }

  // 007_chinar_services.sql
  {
    const missing = checkTablesAndColumns(tables, columns, {
      chinar_services: ['id', 'service_code', 'name', 'standard_rate', 'status'],
      chinar_service_allocations: ['id', 'allocation_code', 'service_id', 'project_id'],
    });
    if (!indexes.has('idx_chinar_services_status')) missing.push('Missing index: idx_chinar_services_status');
    checks.push({
      filename: '007_chinar_services.sql',
      status: missing.length === 0 ? 'pass' : 'fail',
      summary:
        missing.length === 0
          ? 'Chinar Services catalog and allocations schema present.'
          : 'Chinar Services schema from 007_chinar_services.sql is incomplete.',
      missingOrMismatched: missing,
      notes: [],
    });
  }

  // 008_crew_management.sql
  {
    const missing = checkTablesAndColumns(tables, columns, {
      crew_staff: ['id', 'staff_code', 'full_name', 'staff_type', 'record_status', 'deleted_at'],
      project_crew_allocations: ['id', 'allocation_code', 'staff_id', 'project_id'],
      crew_payment_records: ['id', 'record_code', 'record_type', 'staff_id', 'allocation_id'],
      crew_payment_transactions: ['id', 'payment_record_id', 'transaction_code', 'amount'],
      crew_audit_logs: ['id', 'entity_type', 'action'],
    });
    if (!indexes.has('idx_crew_payment_unique_invoice')) {
      missing.push('Missing index: idx_crew_payment_unique_invoice');
    }
    checks.push({
      filename: '008_crew_management.sql',
      status: missing.length === 0 ? 'pass' : 'fail',
      summary:
        missing.length === 0
          ? 'All 5 external crew/freelancer tables and indexes present.'
          : 'Crew management schema from 008_crew_management.sql is incomplete.',
      missingOrMismatched: missing,
      notes: [],
    });
  }

  // 009_projects_management.sql
  {
    const missing = checkTablesAndColumns(tables, columns, {
      projects: ['id', 'project_code', 'name', 'approval_status', 'execution_status', 'currency'],
      project_resource_allocations: [
        'id',
        'allocation_code',
        'project_id',
        'resource_type',
        'resource_source',
        'resource_id',
        'booking_status',
      ],
      project_documents: ['id', 'project_id', 'title', 'file_ref'],
      project_activity_logs: ['id', 'project_id', 'action', 'actor_name'],
    });
    if (!indexes.has('idx_project_allocations_resource')) {
      missing.push('Missing index: idx_project_allocations_resource');
    }
    checks.push({
      filename: '009_projects_management.sql',
      status: missing.length === 0 ? 'pass' : 'fail',
      summary:
        missing.length === 0
          ? 'Projects, resource allocations, documents, and activity log tables present.'
          : 'Projects schema from 009_projects_management.sql is incomplete.',
      missingOrMismatched: missing,
      notes: [],
    });
  }

  // 010_finance_payables.sql
  {
    const missing = checkTablesAndColumns(tables, columns, {
      supplier_payable_commitments: ['id', 'commitment_code', 'project_allocation_id', 'supplier_id', 'deposit_held'],
      supplier_invoices: ['id', 'invoice_code', 'commitment_id', 'invoice_number'],
      supplier_payable_transactions: ['id', 'transaction_code', 'commitment_id', 'transaction_type'],
      crew_payable_commitments: ['id', 'commitment_code', 'project_allocation_id', 'staff_id', 'advances_paid'],
      crew_payment_records: ['commitment_id', 'project_allocation_id'],
      external_equipment_rentals: ['currency', 'project_allocation_id'],
    });
    if (tables.has('crew_payment_records')) {
      const checkDef = await getConstraintDefinition(
        client,
        'crew_payment_records',
        'crew_payment_records_record_type_check'
      );
      if (!checkDef || !checkDef.includes('Advance')) {
        missing.push(
          "Missing or outdated constraint: crew_payment_records_record_type_check must allow 'Advance'."
        );
      }
    }
    checks.push({
      filename: '010_finance_payables.sql',
      status: missing.length === 0 ? 'pass' : 'fail',
      summary:
        missing.length === 0
          ? 'Supplier & crew payables sub-ledgers and additive extensions present.'
          : 'Finance payables schema from 010_finance_payables.sql is incomplete.',
      missingOrMismatched: missing,
      notes: [],
    });
  }

  // 010_project_rest_period.sql
  {
    const missing = checkTablesAndColumns(tables, columns, {
      projects: [
        'rest_days',
        'internal_equipment_rest_percent',
        'external_equipment_rest_percent',
        'internal_employees_rest_percent',
        'external_staff_rest_percent',
        'original_resource_selling_amount',
        'rest_deduction_amount',
        'net_resource_selling_amount',
      ],
    });
    checks.push({
      filename: '010_project_rest_period.sql',
      status: missing.length === 0 ? 'pass' : 'fail',
      summary:
        missing.length === 0
          ? 'All 8 rest period deduction columns present on projects.'
          : 'Rest period columns from 010_project_rest_period.sql are missing.',
      missingOrMismatched: missing,
      notes: [],
    });
  }

  // 011_operational_tasks.sql
  {
    const missing = checkTablesAndColumns(tables, columns, {
      operational_tasks: ['id', 'task_code', 'title', 'department', 'status'],
      operational_task_assignees: ['id', 'task_id', 'employee_id', 'email'],
      operational_task_files: ['id', 'task_id', 'kind', 'data_url'],
      operational_task_comments: ['id', 'task_id', 'author_id', 'message'],
      operational_task_history: ['id', 'task_id', 'action', 'actor_id'],
      operational_task_notifications: ['id', 'task_id', 'recipient_employee_id', 'is_read'],
    });
    checks.push({
      filename: '011_operational_tasks.sql',
      status: missing.length === 0 ? 'pass' : 'fail',
      summary:
        missing.length === 0
          ? 'All 6 operational tasks tables present.'
          : 'Operational tasks schema from 011_operational_tasks.sql is incomplete.',
      missingOrMismatched: missing,
      notes: [],
    });
  }

  // 012_project_flexible_costs.sql
  {
    const missing = checkTablesAndColumns(tables, columns, {
      projects: [
        'logistics_costs',
        'logistics_cost_subtotal',
        'additional_costs',
        'additional_cost_subtotal',
      ],
    });
    checks.push({
      filename: '012_project_flexible_costs.sql',
      status: missing.length === 0 ? 'pass' : 'fail',
      summary:
        missing.length === 0
          ? 'All 4 flexible cost columns present on projects.'
          : 'Flexible cost columns from 012_project_flexible_costs.sql are missing.',
      missingOrMismatched: missing,
      notes: [],
    });
  }

  const failedMigrations = checks.filter((c) => c.status === 'fail').map((c) => c.filename);
  return {
    passed: failedMigrations.length === 0,
    statement: BASELINE_VERIFICATION_STATEMENT,
    targetDatabase,
    checks,
    failedMigrations,
    informationalNotes,
  };
}
