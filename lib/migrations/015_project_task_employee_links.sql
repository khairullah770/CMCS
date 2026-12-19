-- ============================================================================
-- 015_project_task_employee_links.sql
-- Phase 1 Foundation: Backward-compatible internal employee UUID foreign keys
-- on project_resource_allocations and operational_task* tables.
-- - Preserves all existing string IDs (resource_id, employee_id) so existing
--   APIs and workflows continue operating unchanged.
-- - Strictly isolates InternalEmployee allocations from CrewStaff allocations.
-- - Unmatched legacy/mock codes remain NULL without failing migration.
-- ============================================================================

-- 1. Project Resource Allocations -> internal_employee_id (InternalEmployee only)
ALTER TABLE project_resource_allocations
  ADD COLUMN IF NOT EXISTS internal_employee_id UUID REFERENCES employees(id) ON DELETE RESTRICT;

ALTER TABLE project_resource_allocations
  DROP CONSTRAINT IF EXISTS chk_project_alloc_internal_emp_source;

ALTER TABLE project_resource_allocations
  ADD CONSTRAINT chk_project_alloc_internal_emp_source
  CHECK (internal_employee_id IS NULL OR resource_source = 'InternalEmployee');

CREATE INDEX IF NOT EXISTS idx_project_alloc_internal_emp
  ON project_resource_allocations (internal_employee_id)
  WHERE internal_employee_id IS NOT NULL;

UPDATE project_resource_allocations pra
SET internal_employee_id = e.id
FROM employees e
WHERE pra.resource_source = 'InternalEmployee'
  AND pra.internal_employee_id IS NULL
  AND e.deleted_at IS NULL
  AND UPPER(TRIM(pra.resource_id)) = UPPER(e.employee_code);

-- 2. Operational Task Assignees -> employee_uuid
ALTER TABLE operational_task_assignees
  ADD COLUMN IF NOT EXISTS employee_uuid UUID REFERENCES employees(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_optask_assignees_emp_uuid
  ON operational_task_assignees (employee_uuid)
  WHERE employee_uuid IS NOT NULL;

UPDATE operational_task_assignees ota
SET employee_uuid = e.id
FROM employees e
WHERE ota.employee_uuid IS NULL
  AND e.deleted_at IS NULL
  AND (
    UPPER(TRIM(ota.employee_id)) = UPPER(e.employee_code)
    OR (
      TRIM(COALESCE(ota.email, '')) <> ''
      AND LOWER(TRIM(ota.email)) = LOWER(e.work_email)
    )
  );

-- 3. Operational Tasks Creator & Notifications Recipient Links (nullable SET NULL)
ALTER TABLE operational_tasks
  ADD COLUMN IF NOT EXISTS created_by_employee_uuid UUID REFERENCES employees(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_optasks_created_by_emp_uuid
  ON operational_tasks (created_by_employee_uuid)
  WHERE created_by_employee_uuid IS NOT NULL;

UPDATE operational_tasks ot
SET created_by_employee_uuid = e.id
FROM employees e
WHERE ot.created_by_employee_uuid IS NULL
  AND e.deleted_at IS NULL
  AND UPPER(TRIM(ot.created_by_id)) = UPPER(e.employee_code);

ALTER TABLE operational_task_notifications
  ADD COLUMN IF NOT EXISTS recipient_employee_uuid UUID REFERENCES employees(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_optask_notif_emp_uuid
  ON operational_task_notifications (recipient_employee_uuid)
  WHERE recipient_employee_uuid IS NOT NULL;

UPDATE operational_task_notifications otn
SET recipient_employee_uuid = e.id
FROM employees e
WHERE otn.recipient_employee_uuid IS NULL
  AND e.deleted_at IS NULL
  AND UPPER(TRIM(otn.recipient_employee_id)) = UPPER(e.employee_code);
