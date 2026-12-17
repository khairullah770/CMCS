-- 012_project_flexible_costs.sql
-- Additive PostgreSQL migration for separate Logistics Cost and Additional Cost
-- flexible line-item sections on projects/quotations.

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS logistics_costs JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS logistics_cost_subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (logistics_cost_subtotal >= 0),
  ADD COLUMN IF NOT EXISTS additional_costs JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS additional_cost_subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (additional_cost_subtotal >= 0);
