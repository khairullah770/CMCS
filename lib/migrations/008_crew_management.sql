-- ============================================================================
-- CMCS Freelancer & External Crew Management Migration (Strictly Additive)
-- Covers:
--   1. Unified Staff Directory (Freelancer & External Crew only; no functions)
--   2. Project Crew Allocations (per-project rates, date conflict & completion)
--   3. Finance Crew Payment Records (External Invoices & Internal Payment Vouchers)
--   4. Crew Payment Settlement Transactions (Partial & Full Payments Ledger)
--   5. Crew Audit Logs
-- ============================================================================

CREATE TABLE IF NOT EXISTS crew_staff (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_code VARCHAR(30) UNIQUE NOT NULL,
  prefix VARCHAR(20) NOT NULL DEFAULT 'Mr.',
  full_name VARCHAR(200) NOT NULL,
  photo_url TEXT NOT NULL DEFAULT '',
  staff_type VARCHAR(30) NOT NULL CHECK (staff_type IN ('Freelancer', 'External Crew')),
  designation VARCHAR(160) NOT NULL,
  mobile VARCHAR(60) NOT NULL DEFAULT '',
  telephone VARCHAR(60) NOT NULL DEFAULT '',
  email VARCHAR(200) NOT NULL DEFAULT '',
  city VARCHAR(120) NOT NULL DEFAULT '',
  country VARCHAR(120) NOT NULL DEFAULT 'Afghanistan',
  address TEXT NOT NULL DEFAULT '',
  experience TEXT NOT NULL DEFAULT '',
  professional_bio TEXT NOT NULL DEFAULT '',
  skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  supplier_name VARCHAR(180) NOT NULL DEFAULT '',
  company_name VARCHAR(180) NOT NULL DEFAULT '',
  managed_by VARCHAR(150) NOT NULL DEFAULT 'Head of Operations',
  portfolio_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
  availability_status VARCHAR(20) NOT NULL DEFAULT 'Available'
    CHECK (availability_status IN ('Available', 'Unavailable')),
  record_status VARCHAR(20) NOT NULL DEFAULT 'Active'
    CHECK (record_status IN ('Active', 'Inactive')),
  created_by VARCHAR(150),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_crew_staff_type ON crew_staff(staff_type) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_crew_staff_status ON crew_staff(record_status, availability_status) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS project_crew_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_code VARCHAR(40) UNIQUE NOT NULL,
  staff_id UUID NOT NULL REFERENCES crew_staff(id) ON DELETE RESTRICT,
  project_id VARCHAR(80) NOT NULL,
  project_name VARCHAR(255) NOT NULL,
  project_status VARCHAR(40) NOT NULL DEFAULT 'In Progress',
  responsibility VARCHAR(220) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  payment_model VARCHAR(40) NOT NULL
    CHECK (payment_model IN ('Fixed Project Fee', 'Daily Rate', 'Hourly Rate', 'Milestone-based')),
  currency VARCHAR(10) NOT NULL DEFAULT 'AFN' CHECK (currency IN ('AFN', 'USD')),
  units NUMERIC(10, 2) NOT NULL DEFAULT 1 CHECK (units > 0),
  agreed_rate NUMERIC(12, 2) NOT NULL CHECK (agreed_rate >= 0),
  estimated_total_fee NUMERIC(12, 2) NOT NULL CHECK (estimated_total_fee >= 0),
  milestones JSONB NOT NULL DEFAULT '[]'::jsonb,
  allocation_status VARCHAR(30) NOT NULL DEFAULT 'Assigned'
    CHECK (allocation_status IN ('Assigned', 'In Progress', 'Completed', 'Cancelled')),
  notes TEXT NOT NULL DEFAULT '',
  created_by VARCHAR(150) NOT NULL DEFAULT 'Wali Khan',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_crew_allocations_staff ON project_crew_allocations(staff_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_crew_allocations_project ON project_crew_allocations(project_id);

CREATE TABLE IF NOT EXISTS crew_payment_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  record_code VARCHAR(40) UNIQUE NOT NULL,
  record_type VARCHAR(30) NOT NULL CHECK (record_type IN ('External Invoice', 'Payment Voucher')),
  staff_id UUID NOT NULL REFERENCES crew_staff(id) ON DELETE RESTRICT,
  project_id VARCHAR(80) NOT NULL,
  project_name VARCHAR(255) NOT NULL,
  allocation_id UUID NOT NULL REFERENCES project_crew_allocations(id) ON DELETE RESTRICT,
  invoice_number VARCHAR(120) NOT NULL DEFAULT '',
  document_date DATE NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'AFN' CHECK (currency IN ('AFN', 'USD')),
  requested_amount NUMERIC(12, 2) NOT NULL CHECK (requested_amount > 0),
  approved_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (approved_amount >= 0),
  paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  verification_status VARCHAR(30) NOT NULL DEFAULT 'Pending Verification'
    CHECK (verification_status IN ('Pending Verification', 'Verified', 'Rejected')),
  approval_status VARCHAR(30) NOT NULL DEFAULT 'Pending Approval'
    CHECK (approval_status IN ('Pending Approval', 'Approved', 'Rejected')),
  payment_status VARCHAR(30) NOT NULL DEFAULT 'Unpaid'
    CHECK (payment_status IN ('Unpaid', 'Partially Paid', 'Paid')),
  attachment_name VARCHAR(255) NOT NULL DEFAULT '',
  attachment_data TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  rejection_reason TEXT NOT NULL DEFAULT '',
  submitted_by VARCHAR(150) NOT NULL DEFAULT 'Wali Khan',
  verified_by VARCHAR(150) NOT NULL DEFAULT '',
  verified_at TIMESTAMP,
  approved_by VARCHAR(150) NOT NULL DEFAULT '',
  approved_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_crew_payment_unique_invoice
  ON crew_payment_records (LOWER(invoice_number))
  WHERE invoice_number <> '' AND verification_status <> 'Rejected' AND approval_status <> 'Rejected';

CREATE INDEX IF NOT EXISTS idx_crew_payment_staff ON crew_payment_records(staff_id);
CREATE INDEX IF NOT EXISTS idx_crew_payment_allocation ON crew_payment_records(allocation_id);

CREATE TABLE IF NOT EXISTS crew_payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_record_id UUID NOT NULL REFERENCES crew_payment_records(id) ON DELETE RESTRICT,
  transaction_code VARCHAR(40) UNIQUE NOT NULL,
  payment_date DATE NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'AFN' CHECK (currency IN ('AFN', 'USD')),
  payment_method VARCHAR(60) NOT NULL DEFAULT 'Bank Transfer',
  reference_number VARCHAR(120) NOT NULL DEFAULT '',
  receipt_name VARCHAR(255) NOT NULL DEFAULT '',
  receipt_data TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  recorded_by VARCHAR(150) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_crew_tx_record ON crew_payment_transactions(payment_record_id, payment_date DESC);

CREATE TABLE IF NOT EXISTS crew_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type VARCHAR(60) NOT NULL,
  entity_id VARCHAR(120) NOT NULL,
  entity_label VARCHAR(200) NOT NULL DEFAULT '',
  action VARCHAR(80) NOT NULL,
  summary TEXT NOT NULL,
  actor_name VARCHAR(150) NOT NULL,
  actor_role VARCHAR(60) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_crew_audit_created ON crew_audit_logs(created_at DESC);

DROP TRIGGER IF EXISTS update_crew_staff_updated_at ON crew_staff;
CREATE TRIGGER update_crew_staff_updated_at
  BEFORE UPDATE ON crew_staff
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_project_crew_allocations_updated_at ON project_crew_allocations;
CREATE TRIGGER update_project_crew_allocations_updated_at
  BEFORE UPDATE ON project_crew_allocations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_crew_payment_records_updated_at ON crew_payment_records;
CREATE TRIGGER update_crew_payment_records_updated_at
  BEFORE UPDATE ON crew_payment_records
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
