-- ============================================================================
-- 010_finance_payables.sql
-- Additive PostgreSQL schema for CMCS Finance Sub-Ledgers:
--   1. External Supplier Payables (Commitments, Supplier Invoices, Payments & Separate Deposits)
--   2. Freelancer & External Crew Payables (Project-linked Commitments + Advance support)
-- ============================================================================

-- 1. External Supplier Payable Commitments (synced idempotently on Project Approval)
CREATE TABLE IF NOT EXISTS supplier_payable_commitments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  commitment_code VARCHAR(40) UNIQUE NOT NULL,
  project_id TEXT NOT NULL,
  project_name VARCHAR(255) NOT NULL,
  project_allocation_id TEXT UNIQUE,
  allocation_code VARCHAR(40) NOT NULL DEFAULT '',
  supplier_id UUID NOT NULL REFERENCES equipment_suppliers(id) ON DELETE RESTRICT,
  supplier_name VARCHAR(200) NOT NULL,
  catalog_item_id TEXT,
  equipment_name VARCHAR(220) NOT NULL,
  quantity NUMERIC(10, 2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_type VARCHAR(30) NOT NULL DEFAULT 'Per Day',
  unit_rate NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (unit_rate >= 0),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  duration_units NUMERIC(10, 2) NOT NULL DEFAULT 1 CHECK (duration_units > 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'AFN')),
  exchange_rate NUMERIC(12, 4) NOT NULL DEFAULT 70 CHECK (exchange_rate > 0),
  committed_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (committed_amount >= 0),
  additional_charges NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (additional_charges >= 0),
  invoiced_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (invoiced_amount >= 0),
  paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  deposit_held NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (deposit_held >= 0),
  deposit_refunded NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (deposit_refunded >= 0),
  deposit_applied NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (deposit_applied >= 0),
  commitment_status VARCHAR(30) NOT NULL DEFAULT 'Committed'
    CHECK (commitment_status IN ('Committed', 'Partially Invoiced', 'Invoiced', 'Cancelled')),
  payment_status VARCHAR(30) NOT NULL DEFAULT 'Unpaid'
    CHECK (payment_status IN ('Unpaid', 'Partially Paid', 'Paid')),
  notes TEXT NOT NULL DEFAULT '',
  created_by VARCHAR(150) NOT NULL DEFAULT 'System',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_supplier_commitments_project ON supplier_payable_commitments(project_id);
CREATE INDEX IF NOT EXISTS idx_supplier_commitments_supplier ON supplier_payable_commitments(supplier_id);
CREATE INDEX IF NOT EXISTS idx_supplier_commitments_status ON supplier_payable_commitments(commitment_status, payment_status);

-- 2. Supplier Invoices (Actual vendor bills recorded by Finance)
CREATE TABLE IF NOT EXISTS supplier_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_code VARCHAR(40) UNIQUE NOT NULL,
  commitment_id UUID NOT NULL REFERENCES supplier_payable_commitments(id) ON DELETE RESTRICT,
  supplier_id UUID NOT NULL REFERENCES equipment_suppliers(id) ON DELETE RESTRICT,
  supplier_name VARCHAR(200) NOT NULL,
  project_id TEXT NOT NULL,
  project_name VARCHAR(255) NOT NULL,
  invoice_number VARCHAR(120) NOT NULL,
  invoice_date DATE NOT NULL,
  due_date DATE,
  currency VARCHAR(10) NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'AFN')),
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  additional_charges NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (additional_charges >= 0),
  paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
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
  submitted_by VARCHAR(150) NOT NULL,
  verified_by VARCHAR(150) NOT NULL DEFAULT '',
  approved_by VARCHAR(150) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_supplier_invoices_unique_num
  ON supplier_invoices (supplier_id, LOWER(invoice_number))
  WHERE verification_status <> 'Rejected' AND approval_status <> 'Rejected';

CREATE INDEX IF NOT EXISTS idx_supplier_invoices_commitment ON supplier_invoices(commitment_id);

-- 3. Supplier Payable & Deposit Transactions (Rental/Invoice Payments kept strictly separate from Deposits)
CREATE TABLE IF NOT EXISTS supplier_payable_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_code VARCHAR(40) UNIQUE NOT NULL,
  commitment_id UUID NOT NULL REFERENCES supplier_payable_commitments(id) ON DELETE RESTRICT,
  invoice_id UUID REFERENCES supplier_invoices(id) ON DELETE SET NULL,
  supplier_id UUID NOT NULL REFERENCES equipment_suppliers(id) ON DELETE RESTRICT,
  project_id TEXT NOT NULL,
  transaction_type VARCHAR(40) NOT NULL
    CHECK (transaction_type IN (
      'Rental Payment',
      'Invoice Payment',
      'Security Deposit Held',
      'Security Deposit Refunded',
      'Deposit Applied'
    )),
  transaction_date DATE NOT NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'AFN')),
  payment_method VARCHAR(60) NOT NULL DEFAULT 'Bank Transfer',
  reference_number VARCHAR(120) NOT NULL DEFAULT '',
  receipt_name VARCHAR(255) NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  recorded_by VARCHAR(150) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_supplier_tx_commitment ON supplier_payable_transactions(commitment_id, transaction_date DESC);

-- 4. Freelancer & External Crew Payable Commitments (synced idempotently on Project Approval)
CREATE TABLE IF NOT EXISTS crew_payable_commitments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  commitment_code VARCHAR(40) UNIQUE NOT NULL,
  project_id TEXT NOT NULL,
  project_name VARCHAR(255) NOT NULL,
  project_allocation_id TEXT UNIQUE,
  crew_allocation_id UUID REFERENCES project_crew_allocations(id) ON DELETE SET NULL,
  allocation_code VARCHAR(40) NOT NULL DEFAULT '',
  staff_id UUID NOT NULL REFERENCES crew_staff(id) ON DELETE RESTRICT,
  staff_code VARCHAR(30) NOT NULL,
  staff_name VARCHAR(200) NOT NULL,
  staff_type VARCHAR(30) NOT NULL,
  staff_designation VARCHAR(160) NOT NULL DEFAULT '',
  responsibility VARCHAR(220) NOT NULL DEFAULT '',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  payment_model VARCHAR(40) NOT NULL DEFAULT 'Daily Rate',
  currency VARCHAR(10) NOT NULL DEFAULT 'AFN' CHECK (currency IN ('AFN', 'USD')),
  units NUMERIC(10, 2) NOT NULL DEFAULT 1 CHECK (units > 0),
  agreed_rate NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (agreed_rate >= 0),
  agreed_fee NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (agreed_fee >= 0),
  approved_payable NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (approved_payable >= 0),
  advances_paid NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (advances_paid >= 0),
  invoices_vouchers_paid NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (invoices_vouchers_paid >= 0),
  total_paid NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_paid >= 0),
  commitment_status VARCHAR(30) NOT NULL DEFAULT 'Committed'
    CHECK (commitment_status IN ('Committed', 'Active', 'Settled', 'Cancelled')),
  payment_status VARCHAR(30) NOT NULL DEFAULT 'Unpaid'
    CHECK (payment_status IN ('Unpaid', 'Partially Paid', 'Paid')),
  notes TEXT NOT NULL DEFAULT '',
  created_by VARCHAR(150) NOT NULL DEFAULT 'System',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_crew_commitments_staff ON crew_payable_commitments(staff_id);
CREATE INDEX IF NOT EXISTS idx_crew_commitments_project ON crew_payable_commitments(project_id);

-- 5. Extend crew_payment_records to support Advances & link to project allocations / commitments
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_name = 'crew_payment_records'
  ) THEN
    ALTER TABLE crew_payment_records DROP CONSTRAINT IF EXISTS crew_payment_records_record_type_check;
    ALTER TABLE crew_payment_records
      ADD CONSTRAINT crew_payment_records_record_type_check
      CHECK (record_type IN ('External Invoice', 'Payment Voucher', 'Advance'));
    ALTER TABLE crew_payment_records
      ADD COLUMN IF NOT EXISTS commitment_id UUID REFERENCES crew_payable_commitments(id) ON DELETE SET NULL;
    ALTER TABLE crew_payment_records
      ADD COLUMN IF NOT EXISTS project_allocation_id TEXT;
  END IF;
END $$;

-- 6. Extend external_equipment_rentals with currency & project allocation linkage (additive)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_name = 'external_equipment_rentals'
  ) THEN
    ALTER TABLE external_equipment_rentals
      ADD COLUMN IF NOT EXISTS currency VARCHAR(10) NOT NULL DEFAULT 'USD';
    ALTER TABLE external_equipment_rentals
      ADD COLUMN IF NOT EXISTS project_allocation_id TEXT;
  END IF;
END $$;

-- Triggers for updated_at
DROP TRIGGER IF EXISTS update_supplier_commitments_updated_at ON supplier_payable_commitments;
CREATE TRIGGER update_supplier_commitments_updated_at
  BEFORE UPDATE ON supplier_payable_commitments
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_supplier_invoices_updated_at ON supplier_invoices;
CREATE TRIGGER update_supplier_invoices_updated_at
  BEFORE UPDATE ON supplier_invoices
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_crew_commitments_updated_at ON crew_payable_commitments;
CREATE TRIGGER update_crew_commitments_updated_at
  BEFORE UPDATE ON crew_payable_commitments
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
