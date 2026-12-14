-- 009_projects_management.sql
-- Additive PostgreSQL schema for integrated CMCS Production -> Projects,
-- unified resource allocations, project documents, and activity logs.

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  project_code TEXT UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  client_id TEXT,
  client_name VARCHAR(255) NOT NULL,
  client_contact_person VARCHAR(255) NOT NULL DEFAULT '',
  client_phone VARCHAR(100) NOT NULL DEFAULT '',
  client_email VARCHAR(255) NOT NULL DEFAULT '',
  client_address TEXT NOT NULL DEFAULT '',
  owner VARCHAR(255) NOT NULL,
  department VARCHAR(100) NOT NULL DEFAULT 'Production',
  category VARCHAR(120) NOT NULL DEFAULT 'Production',
  description TEXT NOT NULL DEFAULT '',
  tv_program VARCHAR(255) NOT NULL DEFAULT '',
  version VARCHAR(40) NOT NULL DEFAULT 'V1',
  validity VARCHAR(100) NOT NULL DEFAULT 'One Month',
  country VARCHAR(100) NOT NULL DEFAULT 'Afghanistan',
  city VARCHAR(100) NOT NULL DEFAULT 'Kabul',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  execution_status VARCHAR(40) NOT NULL DEFAULT 'Upcoming'
    CHECK (execution_status IN ('Upcoming', 'In Progress', 'Completed', 'Rejected')),
  approval_status VARCHAR(40) NOT NULL DEFAULT 'Draft'
    CHECK (approval_status IN ('Draft', 'Under Review', 'Approved', 'Changes Requested', 'Rejected')),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  currency VARCHAR(10) NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'AFN')),
  exchange_rate NUMERIC(12, 4) NOT NULL DEFAULT 70 CHECK (exchange_rate > 0),
  discount_percent NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
  additional_fees NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (additional_fees >= 0),
  tax_percent NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (tax_percent >= 0),
  additional_copyrights_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (additional_copyrights_cost >= 0),
  additional_copyrights_selling NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (additional_copyrights_selling >= 0),
  additional_supplies_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (additional_supplies_cost >= 0),
  additional_supplies_selling NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (additional_supplies_selling >= 0),
  payment_terms VARCHAR(120) NOT NULL DEFAULT '30 days',
  internal_notes TEXT NOT NULL DEFAULT '',
  financial_notes TEXT NOT NULL DEFAULT '',
  special_instructions TEXT NOT NULL DEFAULT '',
  resource_costs NUMERIC(14, 2) NOT NULL DEFAULT 0,
  selling_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  budget NUMERIC(14, 2) NOT NULL DEFAULT 0,
  quotation_id TEXT,
  revision_comments JSONB NOT NULL DEFAULT '[]'::jsonb,
  submission_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by VARCHAR(255) NOT NULL DEFAULT 'Wali Khan',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS project_resource_allocations (
  id UUID PRIMARY KEY,
  allocation_code TEXT UNIQUE NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  resource_type VARCHAR(30) NOT NULL CHECK (resource_type IN ('Staff', 'Equipment', 'Services')),
  resource_source VARCHAR(40) NOT NULL CHECK (
    resource_source IN (
      'InternalEmployee',
      'CrewStaff',
      'InternalEquipment',
      'EquipmentKit',
      'SupplierCatalog',
      'ChinarService'
    )
  ),
  resource_id TEXT NOT NULL,
  resource_label VARCHAR(255) NOT NULL,
  supplier_id TEXT,
  supplier_name VARCHAR(255),
  assigned_function VARCHAR(180) NOT NULL DEFAULT '',
  quantity NUMERIC(10, 2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_type VARCHAR(30) NOT NULL DEFAULT 'Per Day',
  start_datetime TEXT NOT NULL,
  end_datetime TEXT NOT NULL,
  original_currency VARCHAR(10) NOT NULL DEFAULT 'USD' CHECK (original_currency IN ('USD', 'AFN')),
  cost_rate NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (cost_rate >= 0),
  selling_rate NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (selling_rate >= 0),
  exchange_rate NUMERIC(12, 4) NOT NULL DEFAULT 70 CHECK (exchange_rate > 0),
  discount_percent NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
  tax_percent NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (tax_percent >= 0),
  total_cost NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_selling NUMERIC(14, 2) NOT NULL DEFAULT 0,
  booking_status VARCHAR(30) NOT NULL DEFAULT 'Draft'
    CHECK (booking_status IN ('Draft', 'Provisional', 'Confirmed', 'Completed', 'Released', 'Cancelled')),
  linked_crew_allocation_id TEXT,
  linked_equipment_booking_id TEXT,
  linked_service_allocation_id TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS project_documents (
  id UUID PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  document_type VARCHAR(80) NOT NULL DEFAULT 'Project Brief',
  file_ref TEXT NOT NULL DEFAULT '',
  uploaded_by VARCHAR(255) NOT NULL DEFAULT '',
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS project_activity_logs (
  id UUID PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  action VARCHAR(120) NOT NULL,
  summary TEXT NOT NULL,
  actor_name VARCHAR(255) NOT NULL,
  actor_role VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_projects_approval_status ON projects (approval_status);
CREATE INDEX IF NOT EXISTS idx_projects_client_id ON projects (client_id);
CREATE INDEX IF NOT EXISTS idx_project_allocations_project_id ON project_resource_allocations (project_id);
CREATE INDEX IF NOT EXISTS idx_project_allocations_resource ON project_resource_allocations (resource_type, resource_id, booking_status);
CREATE INDEX IF NOT EXISTS idx_project_activity_project_id ON project_activity_logs (project_id, created_at DESC);
