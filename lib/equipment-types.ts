export type InternalEquipmentStatus =
  | "Available"
  | "Booked"
  | "Under Maintenance"
  | "Lost";

export type EquipmentCategory = {
  id: string;
  name: string;
  description: string;
  isObVan: boolean;
  isSystem: boolean;
  createdAt: string;
};

export type ObVanDetails = {
  unitCode: string;
  plateNumber: string;
  vehicleModel: string;
  chassisNumber: string;
  transmissionSystem: string;
  powerSystem: string;
  crewCapacity: number;
  notes: string;
};

export type ObVanInstalledItem = {
  id: string;
  obVanId: string;
  linkedInternalEquipmentId?: string;
  name: string;
  category?: string;
  brandModel: string;
  serialNumber: string;
  quantity: number;
  status: "Operational" | "Needs Service" | "Removed";
  notes: string;
};

export type InternalEquipmentItem = {
  id: string;
  code: string;
  name: string;
  categoryId?: string;
  category?: string;
  brand: string;
  model: string;
  serialNumber: string;
  quantity: number;
  status: InternalEquipmentStatus;
  image?: string;
  initialValue: number;
  currency: string;
  company: string;
  functions: string[];
  ata: boolean;
  ataInformation: string;
  notes: string;
  obVanDetails?: ObVanDetails;
  installedEquipment?: ObVanInstalledItem[];
  createdAt: string;
  updatedAt: string;
};

export type EquipmentKitItem = {
  internalEquipmentId: string;
  quantity: number;
  notes?: string;
};

export type EquipmentKit = {
  id: string;
  code: string;
  name: string;
  category?: string;
  description: string;
  items: EquipmentKitItem[];
  notes: string;
  isActive: boolean;
  createdAt: string;
};

export type SupplierType = "Company" | "Individual";

export type EquipmentSupplierProfile = {
  id: string;
  code: string;
  name: string;
  supplierType: SupplierType;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  country?: string;
  image?: string;
  taxId?: string;
  notes: string;
  status: "Active" | "Inactive";
  createdAt: string;
};

export type SupplierEquipmentCatalogItem = {
  id: string;
  supplierId: string;
  name: string;
  category?: string;
  brandModel: string;
  availableQuantity: number;
  dailyRate: number;
  currency: string;
  notes: string;
  isActive: boolean;
};

export type EquipmentCondition = "Excellent" | "Good" | "Fair" | "Damaged";

export type SecurityDepositStatus =
  | "Not Required"
  | "Held"
  | "Refunded"
  | "Applied to Balance";

export type RentalPaymentType =
  | "Rental Payment"
  | "Additional Charge"
  | "Security Deposit"
  | "Deposit Refund";

export type RentalPaymentStatus = "Unpaid" | "Partially Paid" | "Paid";

export type RentalPaymentRecord = {
  id: string;
  rentalId: string;
  paymentDate: string;
  amount: number;
  paymentType: RentalPaymentType;
  paymentMethod: string;
  referenceNumber: string;
  receiptName?: string;
  receiptData?: string;
  notes?: string;
  recordedBy: string;
  createdAt: string;
};

export type ExternalRentalTransaction = {
  id: string;
  code: string;
  supplierId: string;
  supplierName: string;
  catalogItemId?: string;
  projectId: string;
  projectName: string;
  equipmentName: string;
  category?: string;
  brandModel: string;
  quantity: number;
  dailyRate: number;
  receivingDate: string;
  expectedReturnDate: string;
  actualReturnDate?: string;
  durationDays: number;
  baseRentalCost: number;
  additionalCharges: number;
  additionalChargesNote: string;
  totalRentalExpense: number; // baseRentalCost + additionalCharges (excludes refundable deposit!)
  securityDeposit: number;
  securityDepositStatus: SecurityDepositStatus;
  amountPaid: number; // total applied toward rental expense
  remainingBalance: number;
  paymentStatus: RentalPaymentStatus;
  conditionOnReceive: EquipmentCondition;
  conditionOnReturn?: EquipmentCondition;
  linkedExpenseId?: string;
  notes: string;
  payments: RentalPaymentRecord[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type EquipmentBookingStatus =
  | "Booked"
  | "Collected"
  | "In Use"
  | "Returned"
  | "Cancelled";

export type EquipmentBooking = {
  id: string;
  code: string;
  projectId: string;
  projectName: string;
  allocationType: "Internal" | "Kit" | "External";
  internalEquipmentId?: string;
  kitId?: string;
  externalRentalId?: string;
  itemLabel: string;
  quantity: number;
  bookingDate: string;
  collectionDate: string;
  usageStartDate: string;
  usageEndDate: string;
  returnDate: string;
  actualReturnedDate?: string;
  status: EquipmentBookingStatus;
  notes: string;
  createdBy: string;
  createdAt: string;
};

export type MaintenanceType =
  | "Repair"
  | "Preventive Service"
  | "Calibration"
  | "Inspection";

export type MaintenanceStatus = "Scheduled" | "In Progress" | "Completed";

export type EquipmentMaintenanceRecord = {
  id: string;
  code: string;
  internalEquipmentId: string;
  equipmentName: string;
  maintenanceType: MaintenanceType;
  issueTitle: string;
  serviceDate: string;
  completionDate?: string;
  vendorOrTechnician: string;
  cost: number;
  currency: string;
  status: MaintenanceStatus;
  notes: string;
  loggedBy: string;
  createdAt: string;
};

export type EquipmentAuditEntry = {
  id: string;
  entityType:
    | "InternalEquipment"
    | "Category"
    | "Kit"
    | "Supplier"
    | "ExternalRental"
    | "RentalPayment"
    | "Booking"
    | "Maintenance";
  entityId: string;
  entityLabel: string;
  action: string;
  actorName: string;
  actorRole: string;
  summary: string;
  createdAt: string;
};

export type EquipmentWorkspaceState = {
  categories: EquipmentCategory[];
  internalEquipment: InternalEquipmentItem[];
  kits: EquipmentKit[];
  suppliers: EquipmentSupplierProfile[];
  supplierCatalog: SupplierEquipmentCatalogItem[];
  externalRentals: ExternalRentalTransaction[];
  bookings: EquipmentBooking[];
  maintenanceLogs: EquipmentMaintenanceRecord[];
  auditLogs: EquipmentAuditEntry[];
  updatedAt: string;
};

export type BookingConflictDetail = {
  equipmentId: string;
  equipmentName: string;
  requestedQty: number;
  totalOwnedQty: number;
  alreadyBookedQty: number;
  availableQty: number;
  reason: string;
  conflictingBookings: {
    bookingCode: string;
    projectName: string;
    usageStartDate: string;
    usageEndDate: string;
    quantity: number;
  }[];
};
