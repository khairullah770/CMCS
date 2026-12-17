import { Project } from "./types";

export type ProjectResourceType = "Staff" | "Equipment" | "Services";

export type ProjectResourceSource =
  | "InternalEmployee"
  | "CrewStaff"
  | "InternalEquipment"
  | "EquipmentKit"
  | "SupplierCatalog"
  | "ChinarService";

export type ProjectBookingStatus =
  | "Draft"
  | "Provisional"
  | "Confirmed"
  | "Completed"
  | "Released"
  | "Cancelled";

export type ProjectUnitType =
  | "Per Hour"
  | "Per Day"
  | "Per Project"
  | "Per Minute"
  | "Per Package"
  | "Custom";

export type ProjectCurrency = "USD" | "AFN";

export interface ProjectResourceAllocation {
  id: string;
  allocationCode: string;
  projectId: string;
  resourceType: ProjectResourceType;
  resourceSource: ProjectResourceSource;
  resourceId: string;
  resourceLabel: string;
  supplierId?: string;
  supplierName?: string;
  assignedFunction: string;
  quantity: number;
  unitType: ProjectUnitType;
  startDateTime: string;
  endDateTime: string;
  originalCurrency: ProjectCurrency;
  costRate: number;
  sellingRate: number;
  exchangeRate: number;
  discountPercent: number;
  taxPercent: number;
  totalCost: number;
  totalSelling: number;
  bookingStatus: ProjectBookingStatus;
  linkedCrewAllocationId?: string;
  linkedEquipmentBookingId?: string;
  linkedServiceAllocationId?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDocumentRecord {
  id: string;
  projectId: string;
  title: string;
  documentType: string;
  fileRef: string;
  uploadedBy: string;
  uploadedAt: string;
}

export interface ProjectActivityRecord {
  id: string;
  projectId: string;
  action: string;
  summary: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
}

export interface ResourceConflictItem {
  allocationId?: string;
  resourceType: ProjectResourceType;
  resourceSource: ProjectResourceSource;
  resourceId: string;
  resourceLabel: string;
  requestedQty: number;
  availableQty: number;
  capacityQty: number;
  reason: string;
  conflictingReferences: string[];
}

export interface ProjectRecordBundle {
  project: Project;
  allocations: ProjectResourceAllocation[];
  documents: ProjectDocumentRecord[];
  activityLogs: ProjectActivityRecord[];
}

export interface ProjectsWorkspaceState {
  projects: Project[];
  allocations: ProjectResourceAllocation[];
  documents: ProjectDocumentRecord[];
  activityLogs: ProjectActivityRecord[];
  updatedAt: string;
}

export interface CatalogResourceOption {
  resourceType: ProjectResourceType;
  resourceSource: ProjectResourceSource;
  resourceId: string;
  code: string;
  name: string;
  assignedFunction: string;
  subtitle: string;
  supplierId?: string;
  supplierName?: string;
  capacityQty: number;
  statusLabel: string;
  isSelectable: boolean;
  defaultUnit: ProjectUnitType;
  defaultCurrency: ProjectCurrency;
  defaultCostRate: number;
  defaultSellingRate: number;
}

export type RestPeriodSectionKey =
  | "internalEquipment"
  | "externalEquipment"
  | "internalEmployees"
  | "externalStaff";

export interface RestPeriodInput {
  restDays?: number;
  internalEquipmentRestPercent?: number;
  externalEquipmentRestPercent?: number;
  internalEmployeesRestPercent?: number;
  externalStaffRestPercent?: number;
}

export interface RestPeriodSectionSummary {
  key: RestPeriodSectionKey;
  label: string;
  assignedCount: number;
  assignedResourceNames: string[];
  assignedFunctions: string[];
  originalSelling: number;
  restPercent: number;
  restDeduction: number;
  netAmount: number;
}

export interface RestPeriodBreakdown {
  restDays: number;
  sections: {
    internalEquipment: RestPeriodSectionSummary;
    externalEquipment: RestPeriodSectionSummary;
    internalEmployees: RestPeriodSectionSummary;
    externalStaff: RestPeriodSectionSummary;
  };
  totalOriginalResourceAmount: number;
  totalRestDeduction: number;
  totalNetResourceAmount: number;
}

