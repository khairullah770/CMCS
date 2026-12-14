export type CrewStaffType = "Freelancer" | "External Crew";
export type CrewAvailability = "Available" | "Unavailable";
export type CrewRecordStatus = "Active" | "Inactive";
export type CrewCurrency = "AFN" | "USD";

export interface CrewPortfolioDocument {
  id: string;
  title: string;
  docType: "Portfolio Link" | "CV / Resume" | "ID / Passport" | "Contract" | "Certificate" | "Other";
  url: string;
  fileName?: string;
  uploadedAt: string;
}

export interface CrewStaffMember {
  id: string;
  staffCode: string;
  prefix: string;
  fullName: string;
  photoUrl: string;
  staffType: CrewStaffType;
  designation: string;
  mobile: string;
  telephone: string;
  email: string;
  city: string;
  country: string;
  address: string;
  experience: string;
  professionalBio: string;
  skills: string[];
  supplierName: string;
  companyName: string;
  managedBy: string;
  portfolioDocuments: CrewPortfolioDocument[];
  availabilityStatus: CrewAvailability;
  recordStatus: CrewRecordStatus;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export type CrewPaymentModel =
  | "Fixed Project Fee"
  | "Daily Rate"
  | "Hourly Rate"
  | "Milestone-based";

export type CrewAllocationStatus =
  | "Assigned"
  | "In Progress"
  | "Completed"
  | "Cancelled";

export interface CrewMilestoneItem {
  id: string;
  title: string;
  amount: number;
}

export interface ProjectCrewAllocation {
  id: string;
  allocationCode: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  staffType: CrewStaffType;
  staffDesignation: string;
  projectId: string;
  projectName: string;
  projectStatus: string;
  responsibility: string;
  startDate: string;
  endDate: string;
  paymentModel: CrewPaymentModel;
  currency: CrewCurrency;
  units: number;
  agreedRate: number;
  estimatedTotalFee: number;
  milestones: CrewMilestoneItem[];
  allocationStatus: CrewAllocationStatus;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type CrewPaymentRecordType = "External Invoice" | "Payment Voucher" | "Advance";
export type CrewVerificationStatus = "Pending Verification" | "Verified" | "Rejected";
export type CrewApprovalStatus = "Pending Approval" | "Approved" | "Rejected";
export type CrewSettlementStatus = "Unpaid" | "Partially Paid" | "Paid";

export interface CrewPaymentTransaction {
  id: string;
  paymentRecordId: string;
  transactionCode: string;
  paymentDate: string;
  amount: number;
  currency: CrewCurrency;
  paymentMethod: string;
  referenceNumber: string;
  receiptName: string;
  receiptData?: string;
  notes: string;
  recordedBy: string;
  createdAt: string;
}

export interface CrewPaymentRecord {
  id: string;
  recordCode: string;
  recordType: CrewPaymentRecordType;
  staffId: string;
  staffCode: string;
  staffName: string;
  staffType: CrewStaffType;
  staffDesignation: string;
  projectId: string;
  projectName: string;
  allocationId: string;
  allocationCode: string;
  commitmentId?: string;
  projectAllocationId?: string;
  allocationTotalFee: number;
  responsibility: string;
  invoiceNumber: string;
  documentDate: string;
  currency: CrewCurrency;
  requestedAmount: number;
  approvedAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  verificationStatus: CrewVerificationStatus;
  approvalStatus: CrewApprovalStatus;
  paymentStatus: CrewSettlementStatus;
  attachmentName: string;
  attachmentData?: string;
  notes: string;
  rejectionReason: string;
  submittedBy: string;
  verifiedBy: string;
  verifiedAt?: string;
  approvedBy: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
  transactions: CrewPaymentTransaction[];
}

export interface CrewAuditEntry {
  id: string;
  entityType: string;
  entityId: string;
  entityLabel: string;
  action: string;
  summary: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
}

export interface StaffCurrencyTotals {
  currency: CrewCurrency;
  agreedFeeTotal: number;
  approvedTotal: number;
  paidTotal: number;
  outstandingTotal: number;
}

export interface StaffFinancialSummary {
  staffId: string;
  totalAllocations: number;
  completedAllocations: number;
  activeAllocations: number;
  paymentRecordsCount: number;
  totalsByCurrency: StaffCurrencyTotals[];
}

export interface AllocationConflict {
  allocationId: string;
  allocationCode: string;
  projectId: string;
  projectName: string;
  responsibility: string;
  startDate: string;
  endDate: string;
  allocationStatus: CrewAllocationStatus;
}

export interface CrewWorkspacePayload {
  staff: CrewStaffMember[];
  allocations: ProjectCrewAllocation[];
  payments: CrewPaymentRecord[];
  auditLogs: CrewAuditEntry[];
}
