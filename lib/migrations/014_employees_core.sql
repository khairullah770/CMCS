-- ============================================================================
-- 014_employees_core.sql
-- Phase 1 Foundation: Internal employees table (strict 1:1 with users)
-- - Completely separate from crew_staff (freelancers & external crew).
-- - Soft-deleted users (deleted_at IS NOT NULL) are excluded from backfill.
-- - Does NOT assume roles.name is job designation (designation backfills NULL).
-- - Does NOT map users.status = 'inactive' to 'suspended' (uses 'pending_hr_classification').
-- ============================================================================

CREATE TABLE IF NOT EXISTS employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  employee_code VARCHAR(30) UNIQUE NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  full_name VARCHAR(200) GENERATED ALWAYS AS (first_name || ' ' || last_name) STORED,
  work_email VARCHAR(255) UNIQUE NOT NULL,
  phone VARCHAR(30) NOT NULL DEFAULT '',
  emergency_contact_name VARCHAR(150) NOT NULL DEFAULT '',
  emergency_contact_phone VARCHAR(30) NOT NULL DEFAULT '',
  department_id UUID NOT NULL REFERENCES departments(id),
  designation VARCHAR(160),
  manager_employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
  employment_type VARCHAR(30) NOT NULL DEFAULT 'unclassified'
    CHECK (employment_type IN ('full-time', 'part-time', 'contract', 'unclassified')),
  employment_status VARCHAR(32) NOT NULL DEFAULT 'active'
    CHECK (
      employment_status IN (
        'active',
        'on_leave',
        'probation',
        'suspended',
        'resigned',
        'terminated',
        'pending_hr_classification'
      )
    ),
  requires_hr_classification BOOLEAN NOT NULL DEFAULT false,
  hr_classification_note TEXT NOT NULL DEFAULT '',
  joining_date DATE NOT NULL,
  termination_date DATE,
  photo_blob_key TEXT,
  biometric_enroll_id VARCHAR(60) UNIQUE,
  notes TEXT NOT NULL DEFAULT '',
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMPTZ,
  CONSTRAINT employee_code_format CHECK (employee_code ~ '^CHN-[A-Z]+-[0-9]{3,}$'),
  CONSTRAINT employees_first_name_nonempty CHECK (TRIM(first_name) <> ''),
  CONSTRAINT employees_last_name_nonempty CHECK (TRIM(last_name) <> '')
);

CREATE INDEX IF NOT EXISTS idx_employees_code
  ON employees (employee_code)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_employees_department
  ON employees (department_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_employees_status
  ON employees (employment_status)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_employees_hr_classification
  ON employees (requires_hr_classification)
  WHERE requires_hr_classification = true AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_employees_work_email
  ON employees (LOWER(work_email))
  WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS update_employees_updated_at ON employees;
CREATE TRIGGER update_employees_updated_at
  BEFORE UPDATE ON employees
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- Pre-Backfill Validation Gate (Mirrors validate-employee-backfill.ts rules)
-- Fails loudly and rolls back if any non-deleted user record is invalid.
-- Never silently skips invalid active users.
-- ============================================================================
DO $$
DECLARE
  invalid_emp_id_count INTEGER;
  dup_emp_id_count INTEGER;
  invalid_email_count INTEGER;
  dup_email_count INTEGER;
  invalid_dept_count INTEGER;
  invalid_role_count INTEGER;
  invalid_name_count INTEGER;
  missing_joining_count INTEGER;
  unsupported_status_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO invalid_emp_id_count
  FROM users
  WHERE deleted_at IS NULL
    AND (
      employee_id IS NULL
      OR TRIM(employee_id) = ''
      OR TRIM(employee_id) !~ '^CHN-[A-Z]+-[0-9]{3,}$'
    );

  IF invalid_emp_id_count > 0 THEN
    RAISE EXCEPTION 'Migration 014 aborted: % active user(s) have missing or malformed employee_id.', invalid_emp_id_count;
  END IF;

  SELECT COUNT(*) INTO dup_emp_id_count
  FROM (
    SELECT LOWER(TRIM(employee_id)) AS norm_code
    FROM users
    WHERE deleted_at IS NULL
    GROUP BY LOWER(TRIM(employee_id))
    HAVING COUNT(*) > 1
  ) dup;

  IF dup_emp_id_count > 0 THEN
    RAISE EXCEPTION 'Migration 014 aborted: % duplicate case-insensitive employee_id group(s) found among active users.', dup_emp_id_count;
  END IF;

  SELECT COUNT(*) INTO invalid_email_count
  FROM users
  WHERE deleted_at IS NULL
    AND (
      email IS NULL
      OR TRIM(email) = ''
      OR TRIM(email) !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
    );

  IF invalid_email_count > 0 THEN
    RAISE EXCEPTION 'Migration 014 aborted: % active user(s) have missing or invalid email.', invalid_email_count;
  END IF;

  SELECT COUNT(*) INTO dup_email_count
  FROM (
    SELECT LOWER(TRIM(email)) AS norm_email
    FROM users
    WHERE deleted_at IS NULL
    GROUP BY LOWER(TRIM(email))
    HAVING COUNT(*) > 1
  ) dup;

  IF dup_email_count > 0 THEN
    RAISE EXCEPTION 'Migration 014 aborted: % duplicate case-insensitive email group(s) found among active users.', dup_email_count;
  END IF;

  SELECT COUNT(*) INTO invalid_dept_count
  FROM users u
  LEFT JOIN departments d ON d.id = u.department_id
  WHERE u.deleted_at IS NULL AND d.id IS NULL;

  IF invalid_dept_count > 0 THEN
    RAISE EXCEPTION 'Migration 014 aborted: % active user(s) reference a missing or invalid department_id.', invalid_dept_count;
  END IF;

  SELECT COUNT(*) INTO invalid_role_count
  FROM users u
  LEFT JOIN roles r ON r.id = u.role_id
  WHERE u.deleted_at IS NULL AND r.id IS NULL;

  IF invalid_role_count > 0 THEN
    RAISE EXCEPTION 'Migration 014 aborted: % active user(s) reference a missing or invalid role_id.', invalid_role_count;
  END IF;

  SELECT COUNT(*) INTO invalid_name_count
  FROM users
  WHERE deleted_at IS NULL
    AND (
      first_name IS NULL OR TRIM(first_name) = ''
      OR last_name IS NULL OR TRIM(last_name) = ''
    );

  IF invalid_name_count > 0 THEN
    RAISE EXCEPTION 'Migration 014 aborted: % active user(s) have blank first_name or last_name.', invalid_name_count;
  END IF;

  SELECT COUNT(*) INTO missing_joining_count
  FROM users
  WHERE deleted_at IS NULL AND joining_date IS NULL;

  IF missing_joining_count > 0 THEN
    RAISE EXCEPTION 'Migration 014 aborted: % active user(s) are missing joining_date.', missing_joining_count;
  END IF;

  SELECT COUNT(*) INTO unsupported_status_count
  FROM users
  WHERE deleted_at IS NULL
    AND LOWER(TRIM(COALESCE(status, ''))) NOT IN ('active', 'inactive', 'suspended');

  IF unsupported_status_count > 0 THEN
    RAISE EXCEPTION 'Migration 014 aborted: % active user(s) have unsupported legacy users.status.', unsupported_status_count;
  END IF;
END $$;

-- ============================================================================
-- Backfill verified non-deleted internal users into employees (1:1 via user_id)
-- Soft-deleted users (deleted_at IS NOT NULL) are intentionally excluded.
-- ============================================================================
INSERT INTO employees (
  user_id,
  employee_code,
  first_name,
  last_name,
  work_email,
  phone,
  department_id,
  designation,
  employment_type,
  employment_status,
  requires_hr_classification,
  hr_classification_note,
  joining_date
)
SELECT
  u.id AS user_id,
  TRIM(u.employee_id) AS employee_code,
  TRIM(u.first_name) AS first_name,
  TRIM(u.last_name) AS last_name,
  LOWER(TRIM(u.email)) AS work_email,
  COALESCE(TRIM(u.phone), '') AS phone,
  u.department_id,
  NULL AS designation, -- Do NOT assume roles.name is actual HR job designation
  CASE
    WHEN LOWER(TRIM(COALESCE(u.employment_type, ''))) IN ('full-time', 'part-time', 'contract')
      THEN LOWER(TRIM(u.employment_type))
    ELSE 'unclassified'
  END AS employment_type,
  CASE
    WHEN LOWER(TRIM(u.status)) = 'inactive' THEN 'pending_hr_classification'
    WHEN LOWER(TRIM(u.status)) = 'suspended' THEN 'suspended'
    ELSE 'active'
  END AS employment_status,
  true AS requires_hr_classification,
  CONCAT_WS(
    ' ',
    'Backfilled from legacy users table.',
    'Actual HR job designation requires classification (RBAC role "' || r.name || '" is not assumed as designation).',
    CASE
      WHEN LOWER(TRIM(u.status)) = 'inactive'
        THEN 'Legacy users.status=inactive requires HR classification (on_leave vs resigned vs terminated).'
      WHEN LOWER(TRIM(u.status)) = 'suspended'
        THEN 'Legacy users.status=suspended; confirm HR employment suspension status.'
      ELSE NULL
    END,
    CASE
      WHEN LOWER(TRIM(COALESCE(u.employment_type, ''))) NOT IN ('full-time', 'part-time', 'contract')
        THEN 'Legacy employment_type missing or ambiguous; marked unclassified for HR review.'
      ELSE NULL
    END
  ) AS hr_classification_note,
  u.joining_date
FROM users u
JOIN roles r ON r.id = u.role_id
JOIN departments d ON d.id = u.department_id
WHERE u.deleted_at IS NULL
ON CONFLICT (user_id) DO NOTHING;
