-- 010_project_rest_period.sql
-- Additive PostgreSQL migration for Financial Estimate Rest Period Deduction fields on projects.

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS rest_days INTEGER NOT NULL DEFAULT 0 CHECK (rest_days >= 0),
  ADD COLUMN IF NOT EXISTS internal_equipment_rest_percent NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (internal_equipment_rest_percent >= 0 AND internal_equipment_rest_percent <= 100),
  ADD COLUMN IF NOT EXISTS external_equipment_rest_percent NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (external_equipment_rest_percent >= 0 AND external_equipment_rest_percent <= 100),
  ADD COLUMN IF NOT EXISTS internal_employees_rest_percent NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (internal_employees_rest_percent >= 0 AND internal_employees_rest_percent <= 100),
  ADD COLUMN IF NOT EXISTS external_staff_rest_percent NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (external_staff_rest_percent >= 0 AND external_staff_rest_percent <= 100),
  ADD COLUMN IF NOT EXISTS original_resource_selling_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rest_deduction_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS net_resource_selling_amount NUMERIC(14, 2) NOT NULL DEFAULT 0;
