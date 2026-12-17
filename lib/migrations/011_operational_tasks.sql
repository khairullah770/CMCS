-- CMCS Operational Task Management Schema Migration
-- Supports cross-department operational tasks, multi-employee assignments,
-- acknowledgements, attachments/deliverables, comments, audit history, and notifications.

CREATE TABLE IF NOT EXISTS operational_tasks (
  id VARCHAR(40) PRIMARY KEY,
  task_code VARCHAR(40) UNIQUE NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  task_type VARCHAR(40) NOT NULL DEFAULT 'Custom',
  custom_type_label VARCHAR(120) NOT NULL DEFAULT '',
  department VARCHAR(120) NOT NULL,
  project_id VARCHAR(40),
  project_name VARCHAR(255),
  priority VARCHAR(20) NOT NULL DEFAULT 'Medium'
    CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
  status VARCHAR(30) NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'In Progress', 'Under Review', 'Changes Requested', 'Completed', 'Rejected')),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  start_date DATE NOT NULL,
  due_date DATE NOT NULL,
  created_by VARCHAR(200) NOT NULL,
  created_by_id VARCHAR(40) NOT NULL,
  review_decision JSONB,
  submitted_for_review_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS operational_task_assignees (
  id VARCHAR(60) PRIMARY KEY,
  task_id VARCHAR(40) NOT NULL REFERENCES operational_tasks(id) ON DELETE CASCADE,
  employee_id VARCHAR(40) NOT NULL,
  name VARCHAR(200) NOT NULL,
  email VARCHAR(255) NOT NULL,
  department VARCHAR(120) NOT NULL,
  designation VARCHAR(160) NOT NULL,
  acknowledged_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS operational_task_files (
  id VARCHAR(60) PRIMARY KEY,
  task_id VARCHAR(40) NOT NULL REFERENCES operational_tasks(id) ON DELETE CASCADE,
  kind VARCHAR(20) NOT NULL CHECK (kind IN ('attachment', 'deliverable')),
  name VARCHAR(255) NOT NULL,
  size BIGINT NOT NULL DEFAULT 0,
  mime_type VARCHAR(160) NOT NULL DEFAULT 'application/octet-stream',
  data_url TEXT NOT NULL,
  uploaded_by VARCHAR(200) NOT NULL,
  uploaded_by_id VARCHAR(40) NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS operational_task_comments (
  id VARCHAR(60) PRIMARY KEY,
  task_id VARCHAR(40) NOT NULL REFERENCES operational_tasks(id) ON DELETE CASCADE,
  author_id VARCHAR(40) NOT NULL,
  author_name VARCHAR(200) NOT NULL,
  author_role VARCHAR(120) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS operational_task_history (
  id VARCHAR(60) PRIMARY KEY,
  task_id VARCHAR(40) NOT NULL REFERENCES operational_tasks(id) ON DELETE CASCADE,
  action VARCHAR(80) NOT NULL,
  actor_id VARCHAR(40) NOT NULL,
  actor_name VARCHAR(200) NOT NULL,
  actor_role VARCHAR(120) NOT NULL,
  summary TEXT NOT NULL,
  from_status VARCHAR(30),
  to_status VARCHAR(30),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS operational_task_notifications (
  id VARCHAR(60) PRIMARY KEY,
  task_id VARCHAR(40) NOT NULL REFERENCES operational_tasks(id) ON DELETE CASCADE,
  task_title VARCHAR(255) NOT NULL,
  recipient_employee_id VARCHAR(40) NOT NULL,
  recipient_name VARCHAR(200) NOT NULL,
  recipient_role VARCHAR(40) NOT NULL,
  title VARCHAR(255) NOT NULL,
  detail TEXT NOT NULL,
  kind VARCHAR(40) NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_optasks_status ON operational_tasks(status);
CREATE INDEX IF NOT EXISTS idx_optasks_dept ON operational_tasks(department);
CREATE INDEX IF NOT EXISTS idx_optasks_due ON operational_tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_optask_assignees_emp ON operational_task_assignees(employee_id);
CREATE INDEX IF NOT EXISTS idx_optask_notif_emp ON operational_task_notifications(recipient_employee_id);
