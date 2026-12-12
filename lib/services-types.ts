export type ServiceUnitType =
  | "Per Hour"
  | "Per Day"
  | "Per Project"
  | "Per Minute"
  | "Per Package"
  | "Custom";

export type ServiceAvailabilityStatus = "Available" | "Busy" | "Inactive";

export type ServiceAllocationStatus =
  | "Scheduled"
  | "In Progress"
  | "Delivered"
  | "Cancelled";

export type ChinarService = {
  id: string;
  code: string;
  name: string;
  serviceLine: string;
  unitType: ServiceUnitType;
  standardRate: number;
  currency: "USD" | "AFN";
  leadTime: string;
  deliverables: string;
  description: string;
  image?: string;
  status: ServiceAvailabilityStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type ServiceAllocation = {
  id: string;
  code: string;
  serviceId: string;
  serviceName: string;
  projectId: string;
  projectName: string;
  quantity: number;
  unitType: ServiceUnitType;
  unitRate: number;
  currency: "USD" | "AFN";
  totalAmount: number;
  startDate: string;
  endDate: string;
  assignedLead: string;
  status: ServiceAllocationStatus;
  notes: string;
  createdAt: string;
};

export type ServicesWorkspaceState = {
  services: ChinarService[];
  allocations: ServiceAllocation[];
  updatedAt: string;
};
