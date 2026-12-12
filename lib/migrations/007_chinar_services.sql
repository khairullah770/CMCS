-- ============================================================================
-- Chinar Services Catalog & Project Service Allocations Migration (Additive)
-- ============================================================================

CREATE TABLE IF NOT EXISTS chinar_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_code VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  service_line VARCHAR(140) NOT NULL DEFAULT '',
  unit_type VARCHAR(40) NOT NULL DEFAULT 'Per Day',
  standard_rate NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (standard_rate >= 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  lead_time VARCHAR(120) NOT NULL DEFAULT '',
  deliverables TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'Busy', 'Inactive')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS chinar_service_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_code VARCHAR(40) UNIQUE NOT NULL,
  service_id UUID NOT NULL REFERENCES chinar_services(id) ON DELETE CASCADE,
  service_name VARCHAR(200) NOT NULL,
  project_id VARCHAR(80) NOT NULL,
  project_name VARCHAR(220) NOT NULL,
  quantity NUMERIC(10, 2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_type VARCHAR(40) NOT NULL DEFAULT 'Per Day',
  unit_rate NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (unit_rate >= 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  assigned_lead VARCHAR(150) NOT NULL DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'In Progress', 'Delivered', 'Cancelled')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_chinar_services_status ON chinar_services(status);
CREATE INDEX IF NOT EXISTS idx_service_allocations_service ON chinar_service_allocations(service_id);
CREATE INDEX IF NOT EXISTS idx_service_allocations_project ON chinar_service_allocations(project_id);
