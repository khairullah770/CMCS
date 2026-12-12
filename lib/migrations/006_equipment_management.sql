-- ============================================================================
-- CMCS Equipment Management Migration (Strictly Non-Destructive / Additive)
-- Covers:
--   1. Custom Equipment Categories (including dedicated OB Van category)
--   2. Internal Equipment + OB Van vehicle details & installed equipment
--   3. Equipment Kits / Groups (virtual bundles; never counted as physical inventory)
--   4. External Rental Suppliers, Supplier Equipment Catalog, & Rental Transactions
--   5. Multi-Payment Rental Ledger & Separate Refundable Security Deposits
--   6. Project Equipment Bookings (with date-range tracking)
--   7. Internal Equipment Maintenance & Repair Logs
--   8. Equipment Audit History & RBAC Permissions
-- ============================================================================

CREATE TABLE IF NOT EXISTS equipment_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) UNIQUE NOT NULL,
  description TEXT,
  is_ob_van BOOLEAN NOT NULL DEFAULT false,
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_by VARCHAR(150),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS internal_equipment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_code VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  category_id UUID REFERENCES equipment_categories(id) ON DELETE SET NULL,
  category_name VARCHAR(120) NOT NULL DEFAULT '',
  brand VARCHAR(120) NOT NULL DEFAULT '',
  model VARCHAR(120) NOT NULL DEFAULT '',
  serial_number VARCHAR(120) NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  status VARCHAR(30) NOT NULL DEFAULT 'Available'
    CHECK (status IN ('Available', 'Booked', 'Under Maintenance', 'Lost')),
  image_url TEXT,
  initial_value NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (initial_value >= 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  company VARCHAR(120) NOT NULL DEFAULT 'CMCS',
  ata BOOLEAN NOT NULL DEFAULT false,
  ata_information TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  ob_van_details JSONB,
  created_by VARCHAR(150),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_internal_equipment_category ON internal_equipment(category_name);
CREATE INDEX IF NOT EXISTS idx_internal_equipment_status ON internal_equipment(status) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS ob_van_installed_equipment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ob_van_id UUID NOT NULL REFERENCES internal_equipment(id) ON DELETE CASCADE,
  linked_internal_equipment_id UUID REFERENCES internal_equipment(id) ON DELETE SET NULL,
  name VARCHAR(200) NOT NULL,
  category VARCHAR(120) NOT NULL DEFAULT 'Broadcast System',
  brand_model VARCHAR(160) NOT NULL DEFAULT '',
  serial_number VARCHAR(120) NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  status VARCHAR(30) NOT NULL DEFAULT 'Operational'
    CHECK (status IN ('Operational', 'Needs Service', 'Removed')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ob_van_installed_van ON ob_van_installed_equipment(ob_van_id);

CREATE TABLE IF NOT EXISTS equipment_kits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kit_code VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(180) NOT NULL,
  category_name VARCHAR(120) NOT NULL DEFAULT 'Production Kit',
  description TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by VARCHAR(150),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS equipment_kit_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kit_id UUID NOT NULL REFERENCES equipment_kits(id) ON DELETE CASCADE,
  internal_equipment_id UUID NOT NULL REFERENCES internal_equipment(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  notes TEXT NOT NULL DEFAULT '',
  UNIQUE (kit_id, internal_equipment_id)
);

CREATE TABLE IF NOT EXISTS equipment_suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_code VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  supplier_type VARCHAR(30) NOT NULL DEFAULT 'Company' CHECK (supplier_type IN ('Company', 'Individual')),
  contact_person VARCHAR(150) NOT NULL DEFAULT '',
  phone VARCHAR(60) NOT NULL DEFAULT '',
  email VARCHAR(200) NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  city VARCHAR(120) NOT NULL DEFAULT '',
  country VARCHAR(120) NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  tax_id VARCHAR(80) NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  created_by VARCHAR(150),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE equipment_suppliers ADD COLUMN IF NOT EXISTS country VARCHAR(120) NOT NULL DEFAULT '';
ALTER TABLE equipment_suppliers ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS supplier_equipment_catalog (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES equipment_suppliers(id) ON DELETE CASCADE,
  name VARCHAR(200) NOT NULL,
  category VARCHAR(120) NOT NULL DEFAULT '',
  brand_model VARCHAR(160) NOT NULL DEFAULT '',
  available_quantity INTEGER NOT NULL DEFAULT 1 CHECK (available_quantity >= 1),
  daily_rental_rate NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (daily_rental_rate >= 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_supplier_catalog_supplier ON supplier_equipment_catalog(supplier_id);

CREATE TABLE IF NOT EXISTS external_equipment_rentals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_code VARCHAR(40) UNIQUE NOT NULL,
  supplier_id UUID NOT NULL REFERENCES equipment_suppliers(id) ON DELETE RESTRICT,
  supplier_name VARCHAR(200) NOT NULL,
  catalog_item_id UUID REFERENCES supplier_equipment_catalog(id) ON DELETE SET NULL,
  project_id VARCHAR(80) NOT NULL,
  project_name VARCHAR(255) NOT NULL,
  equipment_name VARCHAR(200) NOT NULL,
  category VARCHAR(120) NOT NULL DEFAULT '',
  brand_model VARCHAR(160) NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  daily_rate NUMERIC(12, 2) NOT NULL CHECK (daily_rate >= 0),
  receiving_date DATE NOT NULL,
  expected_return_date DATE NOT NULL,
  actual_return_date DATE,
  duration_days INTEGER NOT NULL CHECK (duration_days >= 1),
  base_rental_cost NUMERIC(12, 2) NOT NULL CHECK (base_rental_cost >= 0),
  additional_charges NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (additional_charges >= 0),
  additional_charges_note TEXT NOT NULL DEFAULT '',
  total_rental_expense NUMERIC(12, 2) GENERATED ALWAYS AS (base_rental_cost + additional_charges) STORED,
  security_deposit NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (security_deposit >= 0),
  security_deposit_status VARCHAR(30) NOT NULL DEFAULT 'Not Required'
    CHECK (security_deposit_status IN ('Not Required', 'Held', 'Refunded', 'Applied to Balance')),
  amount_paid NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  payment_status VARCHAR(30) NOT NULL DEFAULT 'Unpaid'
    CHECK (payment_status IN ('Unpaid', 'Partially Paid', 'Paid')),
  condition_on_receive VARCHAR(40) NOT NULL DEFAULT 'Good'
    CHECK (condition_on_receive IN ('Excellent', 'Good', 'Fair', 'Damaged')),
  condition_on_return VARCHAR(40)
    CHECK (condition_on_return IN ('Excellent', 'Good', 'Fair', 'Damaged')),
  linked_expense_id VARCHAR(80),
  notes TEXT NOT NULL DEFAULT '',
  created_by VARCHAR(150),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ext_rentals_supplier ON external_equipment_rentals(supplier_id);
CREATE INDEX IF NOT EXISTS idx_ext_rentals_project ON external_equipment_rentals(project_id);
CREATE INDEX IF NOT EXISTS idx_ext_rentals_payment_status ON external_equipment_rentals(payment_status);

CREATE TABLE IF NOT EXISTS rental_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_id UUID NOT NULL REFERENCES external_equipment_rentals(id) ON DELETE CASCADE,
  payment_date DATE NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  payment_type VARCHAR(40) NOT NULL DEFAULT 'Rental Payment'
    CHECK (payment_type IN ('Rental Payment', 'Additional Charge', 'Security Deposit', 'Deposit Refund')),
  payment_method VARCHAR(60) NOT NULL DEFAULT 'Bank Transfer',
  reference_number VARCHAR(120) NOT NULL DEFAULT '',
  receipt_name VARCHAR(255) NOT NULL DEFAULT '',
  receipt_data TEXT,
  notes TEXT NOT NULL DEFAULT '',
  recorded_by VARCHAR(150) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_rental_payments_rental ON rental_payments(rental_id);

CREATE TABLE IF NOT EXISTS equipment_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_code VARCHAR(40) UNIQUE NOT NULL,
  project_id VARCHAR(80) NOT NULL,
  project_name VARCHAR(255) NOT NULL,
  allocation_type VARCHAR(20) NOT NULL CHECK (allocation_type IN ('Internal', 'Kit', 'External')),
  internal_equipment_id UUID REFERENCES internal_equipment(id) ON DELETE CASCADE,
  kit_id UUID REFERENCES equipment_kits(id) ON DELETE CASCADE,
  external_rental_id UUID REFERENCES external_equipment_rentals(id) ON DELETE CASCADE,
  item_label VARCHAR(220) NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  booking_date DATE NOT NULL,
  collection_date DATE NOT NULL,
  usage_start_date DATE NOT NULL,
  usage_end_date DATE NOT NULL,
  return_date DATE NOT NULL,
  actual_returned_date DATE,
  status VARCHAR(25) NOT NULL DEFAULT 'Booked'
    CHECK (status IN ('Booked', 'Collected', 'In Use', 'Returned', 'Cancelled')),
  notes TEXT NOT NULL DEFAULT '',
  created_by VARCHAR(150) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_equipment_bookings_project ON equipment_bookings(project_id);
CREATE INDEX IF NOT EXISTS idx_equipment_bookings_internal ON equipment_bookings(internal_equipment_id);
CREATE INDEX IF NOT EXISTS idx_equipment_bookings_dates ON equipment_bookings(usage_start_date, usage_end_date);

CREATE TABLE IF NOT EXISTS equipment_maintenance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  maintenance_code VARCHAR(40) UNIQUE NOT NULL,
  internal_equipment_id UUID NOT NULL REFERENCES internal_equipment(id) ON DELETE CASCADE,
  equipment_name VARCHAR(200) NOT NULL,
  maintenance_type VARCHAR(40) NOT NULL DEFAULT 'Repair'
    CHECK (maintenance_type IN ('Repair', 'Preventive Service', 'Calibration', 'Inspection')),
  issue_title VARCHAR(220) NOT NULL,
  service_date DATE NOT NULL,
  completion_date DATE,
  vendor_or_technician VARCHAR(180) NOT NULL DEFAULT '',
  cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  status VARCHAR(30) NOT NULL DEFAULT 'In Progress'
    CHECK (status IN ('Scheduled', 'In Progress', 'Completed')),
  notes TEXT NOT NULL DEFAULT '',
  logged_by VARCHAR(150) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_equipment_maintenance_item ON equipment_maintenance(internal_equipment_id);

CREATE TABLE IF NOT EXISTS equipment_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type VARCHAR(50) NOT NULL,
  entity_id VARCHAR(100) NOT NULL,
  entity_label VARCHAR(255) NOT NULL,
  action VARCHAR(80) NOT NULL,
  actor_name VARCHAR(150) NOT NULL,
  actor_role VARCHAR(40) NOT NULL,
  details JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Update triggers
DROP TRIGGER IF EXISTS update_equipment_categories_updated_at ON equipment_categories;
CREATE TRIGGER update_equipment_categories_updated_at BEFORE UPDATE ON equipment_categories
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_internal_equipment_updated_at ON internal_equipment;
CREATE TRIGGER update_internal_equipment_updated_at BEFORE UPDATE ON internal_equipment
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_ob_van_installed_updated_at ON ob_van_installed_equipment;
CREATE TRIGGER update_ob_van_installed_updated_at BEFORE UPDATE ON ob_van_installed_equipment
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_equipment_kits_updated_at ON equipment_kits;
CREATE TRIGGER update_equipment_kits_updated_at BEFORE UPDATE ON equipment_kits
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_equipment_suppliers_updated_at ON equipment_suppliers;
CREATE TRIGGER update_equipment_suppliers_updated_at BEFORE UPDATE ON equipment_suppliers
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_supplier_catalog_updated_at ON supplier_equipment_catalog;
CREATE TRIGGER update_supplier_catalog_updated_at BEFORE UPDATE ON supplier_equipment_catalog
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_ext_rentals_updated_at ON external_equipment_rentals;
CREATE TRIGGER update_ext_rentals_updated_at BEFORE UPDATE ON external_equipment_rentals
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_equipment_bookings_updated_at ON equipment_bookings;
CREATE TRIGGER update_equipment_bookings_updated_at BEFORE UPDATE ON equipment_bookings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_equipment_maintenance_updated_at ON equipment_maintenance;
CREATE TRIGGER update_equipment_maintenance_updated_at BEFORE UPDATE ON equipment_maintenance
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Seed default categories idempotently
INSERT INTO equipment_categories (name, description, is_ob_van, is_system, created_by)
VALUES
  ('OB Van', 'Outside Broadcast vans and mobile production vehicles with installed gear', true, true, 'System'),
  ('Camera', 'Cinema, broadcast, and ENG camera bodies and lenses', false, true, 'System'),
  ('Lighting', 'LED panels, studio fixtures, and grip lighting equipment', false, true, 'System'),
  ('Audio', 'Wireless microphones, field mixers, and recording audio gear', false, true, 'System'),
  ('DSNG', 'Satellite uplink and live transmission terminals', false, true, 'System'),
  ('Accessories', 'Tripods, monitors, recorders, batteries, and cabling', false, true, 'System'),
  ('Transport', 'Production crew vehicles and logistics support', false, true, 'System')
ON CONFLICT (name) DO NOTHING;

-- Seed RBAC permissions idempotently if permissions table exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'permissions') THEN
    INSERT INTO permissions (name, description, category)
    VALUES
      ('equipment.view', 'View equipment inventory, rentals, bookings, and maintenance', 'equipment'),
      ('equipment.manage', 'Manage internal equipment, OB Vans, categories, kits, bookings, and maintenance', 'equipment'),
      ('equipment.suppliers.manage', 'Register external suppliers and manage supplier rental items', 'equipment'),
      ('equipment.rentals.finance', 'Manage rental payments, additional charges, security deposits, and linked expenses', 'equipment')
    ON CONFLICT (name) DO NOTHING;
  END IF;
END $$;
