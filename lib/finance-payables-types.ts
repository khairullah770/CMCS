import { CrewCurrency, CrewPaymentModel, CrewPaymentRecord, CrewStaffType } from "./crew-types";

export type PayableCurrency = "USD" | "AFN";

export type SupplierCommitmentStatus =
  | "Committed"
  | "Partially Invoiced"
  | "Invoiced"
  | "Cancelled";

export type SupplierPaymentStatus = "Unpaid" | "Partially Paid" | "Paid";

export type SupplierInvoiceVerificationStatus =
  | "Pending Verification"
  | "Verified"
  | "Rejected";

export type SupplierInvoiceApprovalStatus =
  | "Pending Approval"
  | "Approved"
  | "Rejected";

export type SupplierTransactionType =
  | "Rental Payment"
  | "Invoice Payment"
  | "Security Deposit Held"
  | "Security Deposit Refunded"
  | "Deposit Applied";

export interface SupplierPayableCommitment {
  id: string;
  commitmentCode: string;
  projectId: string;
  projectName: string;
  projectAllocationId?: string;
  allocationCode: string;
  supplierId: string;
  supplierName: string;
  catalogItemId?: string;
  equipmentName: string;
  quantity: number;
  unitType: string;
  unitRate: number;
  startDate: string;
  endDate: string;
  durationUnits: number;
  currency: PayableCurrency;
  exchangeRate: number;
  committedAmount: number;
  additionalCharges: number;
  totalRentalExpense: number;
  invoicedAmount: number;
  paidAmount: number;
  outstandingBalance: number;
  depositHeld: number;
  depositRefunded: number;
  depositApplied: number;
  netDepositHeld: number;
  commitmentStatus: SupplierCommitmentStatus;
  paymentStatus: SupplierPaymentStatus;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierInvoiceRecord {
  id: string;
  invoiceCode: string;
  commitmentId: string;
  commitmentCode: string;
  supplierId: string;
  supplierName: string;
  projectId: string;
  projectName: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  currency: PayableCurrency;
  amount: number;
  additionalCharges: number;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  verificationStatus: SupplierInvoiceVerificationStatus;
  approvalStatus: SupplierInvoiceApprovalStatus;
  paymentStatus: SupplierPaymentStatus;
  attachmentName: string;
  attachmentData?: string;
  notes: string;
  rejectionReason: string;
  submittedBy: string;
  verifiedBy: string;
  approvedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierPayableTransaction {
  id: string;
  transactionCode: string;
  commitmentId: string;
  commitmentCode: string;
  invoiceId?: string;
  invoiceNumber?: string;
  supplierId: string;
  supplierName: string;
  projectId: string;
  projectName: string;
  transactionType: SupplierTransactionType;
  transactionDate: string;
  amount: number;
  currency: PayableCurrency;
  paymentMethod: string;
  referenceNumber: string;
  receiptName: string;
  notes: string;
  recordedBy: string;
  createdAt: string;
}

export interface SupplierCurrencyBalanceSummary {
  currency: PayableCurrency;
  commitmentCount: number;
  totalCommitted: number;
  totalRentalExpense: number;
  totalInvoiced: number;
  totalPaid: number;
  outstandingBalance: number;
  depositHeldTotal: number;
  depositRefundedTotal: number;
  netDepositHeld: number;
}

export interface SupplierPayableLedgerSummary {
  supplierId: string;
  supplierName: string;
  byCurrency: SupplierCurrencyBalanceSummary[];
}

export type CrewCommitmentStatus = "Committed" | "Active" | "Settled" | "Cancelled";

export interface CrewPayableCommitment {
  id: string;
  commitmentCode: string;
  projectId: string;
  projectName: string;
  projectAllocationId?: string;
  crewAllocationId?: string;
  allocationCode: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  staffType: CrewStaffType;
  staffDesignation: string;
  responsibility: string;
  startDate: string;
  endDate: string;
  paymentModel: CrewPaymentModel | string;
  currency: CrewCurrency;
  units: number;
  agreedRate: number;
  agreedFee: number;
  requestedTotal: number;
  approvedPayable: number;
  advancesRequested: number;
  advancesPaid: number;
  invoicesVouchersPaid: number;
  totalPaid: number;
  approvedOutstanding: number;
  uncommittedFeeRemaining: number;
  commitmentStatus: CrewCommitmentStatus;
  paymentStatus: SupplierPaymentStatus;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CrewMemberCurrencySummary {
  currency: CrewCurrency;
  agreedFees: number;
  approvedPayables: number;
  advancesPaid: number;
  vouchersInvoicesPaid: number;
  totalPaid: number;
  outstandingApproved: number;
  unbilledAgreed: number;
}

export interface CrewMemberFinancialHistoryItem {
  commitmentId: string;
  commitmentCode: string;
  projectId: string;
  projectName: string;
  allocationCode: string;
  responsibility: string;
  startDate: string;
  endDate: string;
  paymentModel: string;
  currency: CrewCurrency;
  agreedFee: number;
  approvedPayable: number;
  advancesPaid: number;
  totalPaid: number;
  outstandingApproved: number;
  commitmentStatus: CrewCommitmentStatus;
  paymentStatus: SupplierPaymentStatus;
  records: CrewPaymentRecord[];
}

export interface CrewMemberFinancialHistorySummary {
  staffId: string;
  staffCode: string;
  staffName: string;
  staffType: CrewStaffType;
  staffDesignation: string;
  projectCount: number;
  recordCount: number;
  byCurrency: CrewMemberCurrencySummary[];
  items: CrewMemberFinancialHistoryItem[];
}

export interface FinancePayablesAuditEntry {
  id: string;
  ledger: "SupplierPayables" | "CrewPayables";
  entityId: string;
  entityLabel: string;
  action: string;
  summary: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
}

export interface FinancePayablesWorkspaceState {
  supplierCommitments: SupplierPayableCommitment[];
  supplierInvoices: SupplierInvoiceRecord[];
  supplierTransactions: SupplierPayableTransaction[];
  crewCommitments: CrewPayableCommitment[];
  auditLogs: FinancePayablesAuditEntry[];
  updatedAt: string;
}
