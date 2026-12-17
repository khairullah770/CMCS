import {
  ProjectCurrency,
  ProjectResourceAllocation,
  ProjectResourceSource,
  ProjectResourceType,
  ProjectUnitType,
  ResourceConflictItem,
  RestPeriodBreakdown,
  RestPeriodInput,
  RestPeriodSectionKey,
  RestPeriodSectionSummary,
} from "./project-types";
import type { FlexibleCostItem } from "./types";
import { CrewStaffMember, ProjectCrewAllocation } from "./crew-types";
import {
  EquipmentBooking,
  EquipmentKit,
  EquipmentMaintenanceRecord,
  EquipmentSupplierProfile,
  ExternalRentalTransaction,
  InternalEquipmentItem,
  SupplierEquipmentCatalogItem,
} from "./equipment-types";
import { ChinarService, ServiceAllocation } from "./services-types";

export function round2(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function normalizeFlexibleCostItems(
  items?: ReadonlyArray<{ id?: string; name?: string; cost?: number }> | null,
): FlexibleCostItem[] {
  if (!Array.isArray(items)) return [];
  const normalized: FlexibleCostItem[] = [];
  for (let idx = 0; idx < items.length; idx++) {
    const raw = items[idx];
    if (!raw || typeof raw !== "object") continue;
    const name = String(raw.name ?? "").trim();
    if (!name) continue;
    const numericCost = Number(raw.cost);
    const cost = Number.isFinite(numericCost) ? round2(Math.max(0, numericCost)) : 0;
    const id = String(raw.id ?? "").trim() || `fc-${idx + 1}`;
    normalized.push({ id, name, cost });
  }
  return normalized;
}

export function computeFlexibleCostSubtotal(
  items?: ReadonlyArray<{ cost?: number }> | null,
): number {
  if (!Array.isArray(items) || items.length === 0) return 0;
  let total = 0;
  for (const item of items) {
    const numeric = Number(item?.cost);
    if (Number.isFinite(numeric) && numeric > 0) {
      total += numeric;
    }
  }
  return round2(total);
}

/**
 * Converts amounts between USD and AFN using explicit exchangeRate (AFN per 1 USD).
 * Preserves original currency values cleanly without implicit mixing.
 */
export function convertCurrency(
  amount: number,
  fromCurrency: ProjectCurrency,
  toCurrency: ProjectCurrency,
  exchangeRate: number,
): number {
  const cleanAmount = Number(amount) || 0;
  if (fromCurrency === toCurrency) return round2(cleanAmount);
  const safeRate = Math.max(1, Number(exchangeRate) || 70);
  if (fromCurrency === "USD" && toCurrency === "AFN") {
    return round2(cleanAmount * safeRate);
  }
  return round2(cleanAmount / safeRate);
}

/**
 * Calculates billing duration multiplier for a line allocation.
 */
export function computeAllocationMultiplier(
  unitType: ProjectUnitType,
  startDateTime: string,
  endDateTime: string,
): number {
  if (unitType === "Per Project" || unitType === "Per Package" || unitType === "Per Minute" || unitType === "Custom") {
    return 1;
  }
  const s = Date.parse(startDateTime);
  const e = Date.parse(endDateTime);
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 1;

  if (unitType === "Per Hour") {
    return Math.max(1, Math.ceil((e - s) / 3600000));
  }

  // Per Day: inclusive calendar days
  const sDay = Date.parse(`${startDateTime.slice(0, 10)}T00:00:00Z`);
  const eDay = Date.parse(`${endDateTime.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(sDay) || Number.isNaN(eDay) || eDay < sDay) return 1;
  return Math.max(1, Math.round((eDay - sDay) / 86400000) + 1);
}

export function computeAllocationLineTotals(
  item: Pick<
    ProjectResourceAllocation,
    | "unitType"
    | "startDateTime"
    | "endDateTime"
    | "quantity"
    | "costRate"
    | "sellingRate"
    | "originalCurrency"
    | "exchangeRate"
    | "discountPercent"
    | "taxPercent"
  >,
  projectCurrency: ProjectCurrency,
  projectExchangeRate: number,
): {
  multiplier: number;
  lineCostOriginal: number;
  lineSellingOriginal: number;
  lineCostProject: number;
  lineSellingProject: number;
} {
  const multiplier = computeAllocationMultiplier(
    item.unitType,
    item.startDateTime,
    item.endDateTime,
  );
  const qty = Math.max(0.5, Number(item.quantity) || 1);
  const effectiveRate = item.exchangeRate > 0 ? item.exchangeRate : projectExchangeRate;

  const lineCostOriginal = round2(Math.max(0, Number(item.costRate) || 0) * qty * multiplier);
  const grossSellingOriginal = round2(
    Math.max(0, Number(item.sellingRate) || 0) * qty * multiplier,
  );
  const discountPct = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));
  const lineSellingOriginal = round2(grossSellingOriginal * (1 - discountPct / 100));

  return {
    multiplier,
    lineCostOriginal,
    lineSellingOriginal,
    lineCostProject: convertCurrency(
      lineCostOriginal,
      item.originalCurrency,
      projectCurrency,
      effectiveRate,
    ),
    lineSellingProject: convertCurrency(
      lineSellingOriginal,
      item.originalCurrency,
      projectCurrency,
      effectiveRate,
    ),
  };
}

export function classifyAllocationRestSection(
  line: Pick<ProjectResourceAllocation, "resourceType" | "resourceSource">,
): RestPeriodSectionKey | null {
  if (line.resourceType === "Equipment") {
    if (line.resourceSource === "SupplierCatalog") {
      return "externalEquipment";
    }
    if (
      line.resourceSource === "InternalEquipment" ||
      line.resourceSource === "EquipmentKit"
    ) {
      return "internalEquipment";
    }
    return "internalEquipment";
  }
  if (line.resourceType === "Staff") {
    if (line.resourceSource === "CrewStaff") {
      return "externalStaff";
    }
    if (line.resourceSource === "InternalEmployee") {
      return "internalEmployees";
    }
    return "externalStaff";
  }
  return null;
}

export function sanitizeRestPercent(value: number | undefined): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return round2(Math.min(100, Math.max(0, numeric)));
}

export function sanitizeRestDays(value: number | undefined): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.floor(numeric));
}

/**
 * Pure, deterministic Rest Period Deduction calculator across the 4 independent resource categories:
 * - A. Internal Equipment (InternalEquipment, EquipmentKit)
 * - B. External Equipment (SupplierCatalog)
 * - C. Internal Employees (InternalEmployee)
 * - D. External Staff / Crew / Freelancers (CrewStaff)
 *
 * Formula per section:
 *   Rest Deduction = Section Client Selling Amount * (Rest Percentage / 100)
 *   Net Amount = Section Client Selling Amount - Rest Deduction
 * Note: Rest Days is strictly manual metadata for quotation display and NEVER multiplies into financial math.
 */
export function calculateRestPeriodBreakdown(params: {
  allocations: ProjectResourceAllocation[];
  currency: ProjectCurrency;
  exchangeRate: number;
  restDays?: number;
  internalEquipmentRestPercent?: number;
  externalEquipmentRestPercent?: number;
  internalEmployeesRestPercent?: number;
  externalStaffRestPercent?: number;
}): RestPeriodBreakdown {
  const { allocations, currency, exchangeRate } = params;
  const activeLines = allocations.filter(
    (a) => a.bookingStatus !== "Released" && a.bookingStatus !== "Cancelled",
  );

  const buckets: Record<
    RestPeriodSectionKey,
    { label: string; names: string[]; functions: string[]; originalSelling: number; percent: number }
  > = {
    internalEquipment: {
      label: "Internal Equipment",
      names: [],
      functions: [],
      originalSelling: 0,
      percent: sanitizeRestPercent(params.internalEquipmentRestPercent),
    },
    externalEquipment: {
      label: "External Equipment",
      names: [],
      functions: [],
      originalSelling: 0,
      percent: sanitizeRestPercent(params.externalEquipmentRestPercent),
    },
    internalEmployees: {
      label: "Internal Employees",
      names: [],
      functions: [],
      originalSelling: 0,
      percent: sanitizeRestPercent(params.internalEmployeesRestPercent),
    },
    externalStaff: {
      label: "External Staff / Crew / Freelancers",
      names: [],
      functions: [],
      originalSelling: 0,
      percent: sanitizeRestPercent(params.externalStaffRestPercent),
    },
  };

  for (const line of activeLines) {
    const key = classifyAllocationRestSection(line);
    if (!key) continue;
    const totals = computeAllocationLineTotals(line, currency, exchangeRate);
    buckets[key].names.push(line.resourceLabel);
    if (line.assignedFunction) {
      buckets[key].functions.push(line.assignedFunction);
    }
    buckets[key].originalSelling = round2(buckets[key].originalSelling + totals.lineSellingProject);
  }

  const buildSection = (key: RestPeriodSectionKey): RestPeriodSectionSummary => {
    const bucket = buckets[key];
    const originalSelling = round2(bucket.originalSelling);
    const restPercent = bucket.percent;
    const restDeduction = round2(originalSelling * (restPercent / 100));
    const netAmount = round2(Math.max(0, originalSelling - restDeduction));
    return {
      key,
      label: bucket.label,
      assignedCount: bucket.names.length,
      assignedResourceNames: bucket.names,
      assignedFunctions: bucket.functions,
      originalSelling,
      restPercent,
      restDeduction,
      netAmount,
    };
  };

  const internalEquipment = buildSection("internalEquipment");
  const externalEquipment = buildSection("externalEquipment");
  const internalEmployees = buildSection("internalEmployees");
  const externalStaff = buildSection("externalStaff");

  const totalOriginalResourceAmount = round2(
    internalEquipment.originalSelling +
      externalEquipment.originalSelling +
      internalEmployees.originalSelling +
      externalStaff.originalSelling,
  );
  const totalRestDeduction = round2(
    internalEquipment.restDeduction +
      externalEquipment.restDeduction +
      internalEmployees.restDeduction +
      externalStaff.restDeduction,
  );
  const totalNetResourceAmount = round2(
    internalEquipment.netAmount +
      externalEquipment.netAmount +
      internalEmployees.netAmount +
      externalStaff.netAmount,
  );

  return {
    restDays: sanitizeRestDays(params.restDays),
    sections: {
      internalEquipment,
      externalEquipment,
      internalEmployees,
      externalStaff,
    },
    totalOriginalResourceAmount,
    totalRestDeduction,
    totalNetResourceAmount,
  };
}

export interface ProjectFinancialSummary {
  currency: ProjectCurrency;
  exchangeRate: number;
  staffCost: number;
  equipmentCost: number;
  servicesCost: number;
  copyrightsCost: number;
  suppliesCost: number;
  totalCost: number;
  originalStaffSelling: number;
  originalEquipmentSelling: number;
  staffRestDeduction: number;
  equipmentRestDeduction: number;
  staffSelling: number;
  equipmentSelling: number;
  servicesSelling: number;
  copyrightsSelling: number;
  suppliesSelling: number;
  originalResourceSelling: number;
  restDeductionAmount: number;
  netResourceSelling: number;
  restDays: number;
  restPeriod: RestPeriodBreakdown;
  originalGrossSelling: number;
  grossSelling: number;
  discountPercent: number;
  discountAmount: number;
  subtotalWithoutFees: number;
  additionalFees: number;
  totalWithFees: number;
  taxPercent: number;
  taxAmount: number;
  existingSectionsTotal: number;
  logisticsCosts: FlexibleCostItem[];
  logisticsCostSubtotal: number;
  additionalCosts: FlexibleCostItem[];
  additionalCostSubtotal: number;
  quotedTotal: number;
  estimatedProfit: number;
  profitMarginPercent: number;
}

export function calculateProjectFinancials(params: {
  allocations: ProjectResourceAllocation[];
  currency: ProjectCurrency;
  exchangeRate: number;
  discountPercent: number;
  additionalFees: number;
  taxPercent: number;
  additionalCopyrightsCost?: number;
  additionalCopyrightsSelling?: number;
  additionalSuppliesCost?: number;
  additionalSuppliesSelling?: number;
  restPeriod?: RestPeriodInput;
  logisticsCosts?: FlexibleCostItem[];
  additionalCosts?: FlexibleCostItem[];
}): ProjectFinancialSummary {
  const {
    allocations,
    currency,
    exchangeRate,
    discountPercent,
    additionalFees,
    taxPercent,
    additionalCopyrightsCost = 0,
    additionalCopyrightsSelling = 0,
    additionalSuppliesCost = 0,
    additionalSuppliesSelling = 0,
    restPeriod,
    logisticsCosts: rawLogisticsCosts,
    additionalCosts: rawAdditionalCosts,
  } = params;

  const activeLines = allocations.filter(
    (a) => a.bookingStatus !== "Released" && a.bookingStatus !== "Cancelled",
  );

  let staffCost = 0;
  let equipmentCost = 0;
  let servicesCost = 0;
  let originalStaffSelling = 0;
  let originalEquipmentSelling = 0;
  let servicesSelling = 0;

  for (const line of activeLines) {
    const totals = computeAllocationLineTotals(line, currency, exchangeRate);
    if (line.resourceType === "Staff") {
      staffCost += totals.lineCostProject;
      originalStaffSelling += totals.lineSellingProject;
    } else if (line.resourceType === "Equipment") {
      equipmentCost += totals.lineCostProject;
      originalEquipmentSelling += totals.lineSellingProject;
    } else {
      servicesCost += totals.lineCostProject;
      servicesSelling += totals.lineSellingProject;
    }
  }

  const restPeriodBreakdown = calculateRestPeriodBreakdown({
    allocations: activeLines,
    currency,
    exchangeRate,
    restDays: restPeriod?.restDays,
    internalEquipmentRestPercent: restPeriod?.internalEquipmentRestPercent,
    externalEquipmentRestPercent: restPeriod?.externalEquipmentRestPercent,
    internalEmployeesRestPercent: restPeriod?.internalEmployeesRestPercent,
    externalStaffRestPercent: restPeriod?.externalStaffRestPercent,
  });

  const staffRestDeduction = round2(
    restPeriodBreakdown.sections.internalEmployees.restDeduction +
      restPeriodBreakdown.sections.externalStaff.restDeduction,
  );
  const equipmentRestDeduction = round2(
    restPeriodBreakdown.sections.internalEquipment.restDeduction +
      restPeriodBreakdown.sections.externalEquipment.restDeduction,
  );

  const staffSelling = round2(
    restPeriodBreakdown.sections.internalEmployees.netAmount +
      restPeriodBreakdown.sections.externalStaff.netAmount,
  );
  const equipmentSelling = round2(
    restPeriodBreakdown.sections.internalEquipment.netAmount +
      restPeriodBreakdown.sections.externalEquipment.netAmount,
  );

  const copyrightsCost = round2(Math.max(0, additionalCopyrightsCost));
  const copyrightsSelling = round2(Math.max(0, additionalCopyrightsSelling));
  const suppliesCost = round2(Math.max(0, additionalSuppliesCost));
  const suppliesSelling = round2(Math.max(0, additionalSuppliesSelling));

  const totalCost = round2(
    staffCost + equipmentCost + servicesCost + copyrightsCost + suppliesCost,
  );
  const originalGrossSelling = round2(
    originalStaffSelling +
      originalEquipmentSelling +
      servicesSelling +
      copyrightsSelling +
      suppliesSelling,
  );
  // Staff and Equipment already reflect their Rest Period deductions; do NOT subtract restDeductionAmount again.
  const grossSelling = round2(
    staffSelling +
      equipmentSelling +
      servicesSelling +
      copyrightsSelling +
      suppliesSelling,
  );

  const cleanDiscountPct = Math.min(100, Math.max(0, Number(discountPercent) || 0));
  const discountAmount = round2(grossSelling * (cleanDiscountPct / 100));
  const subtotalWithoutFees = round2(Math.max(0, grossSelling - discountAmount));
  const cleanFees = round2(Math.max(0, Number(additionalFees) || 0));
  const totalWithFees = round2(subtotalWithoutFees + cleanFees);
  const cleanTaxPct = Math.max(0, Number(taxPercent) || 0);
  const taxAmount = round2(totalWithFees * (cleanTaxPct / 100));
  const existingSectionsTotal = round2(totalWithFees + taxAmount);

  const logisticsCosts = normalizeFlexibleCostItems(rawLogisticsCosts);
  const logisticsCostSubtotal = computeFlexibleCostSubtotal(logisticsCosts);
  const additionalCosts = normalizeFlexibleCostItems(rawAdditionalCosts);
  const additionalCostSubtotal = computeFlexibleCostSubtotal(additionalCosts);

  // Grand Total = Existing Cost Sections + Logistics Cost Subtotal + Additional Cost Subtotal
  const quotedTotal = round2(
    existingSectionsTotal + logisticsCostSubtotal + additionalCostSubtotal,
  );
  const estimatedProfit = round2(totalWithFees - totalCost);
  const profitMarginPercent =
    totalWithFees > 0 ? round2((estimatedProfit / totalWithFees) * 100) : 0;

  return {
    currency,
    exchangeRate: Math.max(1, Number(exchangeRate) || 70),
    staffCost: round2(staffCost),
    equipmentCost: round2(equipmentCost),
    servicesCost: round2(servicesCost),
    copyrightsCost,
    suppliesCost,
    totalCost,
    originalStaffSelling: round2(originalStaffSelling),
    originalEquipmentSelling: round2(originalEquipmentSelling),
    staffRestDeduction,
    equipmentRestDeduction,
    staffSelling,
    equipmentSelling,
    servicesSelling: round2(servicesSelling),
    copyrightsSelling,
    suppliesSelling,
    originalResourceSelling: restPeriodBreakdown.totalOriginalResourceAmount,
    restDeductionAmount: restPeriodBreakdown.totalRestDeduction,
    netResourceSelling: restPeriodBreakdown.totalNetResourceAmount,
    restDays: restPeriodBreakdown.restDays,
    restPeriod: restPeriodBreakdown,
    originalGrossSelling,
    grossSelling,
    discountPercent: cleanDiscountPct,
    discountAmount,
    subtotalWithoutFees,
    additionalFees: cleanFees,
    totalWithFees,
    taxPercent: cleanTaxPct,
    taxAmount,
    existingSectionsTotal,
    logisticsCosts,
    logisticsCostSubtotal,
    additionalCosts,
    additionalCostSubtotal,
    quotedTotal,
    estimatedProfit,
    profitMarginPercent,
  };
}

export function dateWindowsOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): boolean {
  const sA = startA.slice(0, 10);
  const eA = endA.slice(0, 10) || sA;
  const sB = startB.slice(0, 10);
  const eB = endB.slice(0, 10) || sB;
  if (!sA || !eA || !sB || !eB) return false;
  return sA <= eB && eA >= sB;
}

export function getServiceCapacity(service: ChinarService): number {
  if (service.status === "Inactive") return 0;
  // Post-production edit bays or audio suites can serve concurrent bookings up to room count;
  // single-unit transmission/OB switching units remain capacity 1.
  if (service.id === "SRV-001" || service.code === "SRV-0001") return 2;
  if (service.id === "SRV-006" || service.code === "SRV-0006") return 2;
  if (service.id === "SRV-008" || service.code === "SRV-0008") return 3;
  return 1;
}

/**
 * Server-authoritative availability & capacity validation across:
 * - Crew Staff & Internal Employees
 * - Internal Equipment Inventory + Equipment Kits (expanded to physical stock) + Maintenance Schedules
 * - External Supplier Rental Catalog Capacity + Active External Rentals
 * - Chinar Services Catalog & Concurrent Capacity
 */
export function validateProjectAllocations(params: {
  projectId: string;
  allocations: ProjectResourceAllocation[];
  existingProjectAllocations: ProjectResourceAllocation[];
  crewStaff: CrewStaffMember[];
  crewAllocations: ProjectCrewAllocation[];
  internalEmployees: Array<{
    employeeId: string;
    name: string;
    role: string;
    department: string;
    accountStatus?: string;
  }>;
  internalEquipment: InternalEquipmentItem[];
  kits: EquipmentKit[];
  equipmentBookings: EquipmentBooking[];
  equipmentMaintenance: EquipmentMaintenanceRecord[];
  suppliers: EquipmentSupplierProfile[];
  supplierCatalog: SupplierEquipmentCatalogItem[];
  externalRentals: ExternalRentalTransaction[];
  services: ChinarService[];
  serviceAllocations: ServiceAllocation[];
}): {
  valid: boolean;
  conflicts: ResourceConflictItem[];
  warnings: string[];
} {
  const conflicts: ResourceConflictItem[] = [];
  const warnings: string[] = [];

  const activeHoldStatuses = new Set(["Provisional", "Confirmed"]);
  const otherProjectAllocations = params.existingProjectAllocations.filter(
    (a) =>
      a.projectId !== params.projectId &&
      activeHoldStatuses.has(a.bookingStatus),
  );

  // Linked IDs belonging to the current project (to avoid self-collision on resubmit/approve)
  const currentProjectLinkedCrewIds = new Set(
    params.allocations.map((a) => a.linkedCrewAllocationId).filter(Boolean),
  );
  const currentProjectLinkedEquipIds = new Set(
    params.allocations.map((a) => a.linkedEquipmentBookingId).filter(Boolean),
  );
  const currentProjectLinkedServiceIds = new Set(
    params.allocations.map((a) => a.linkedServiceAllocationId).filter(Boolean),
  );

  const linesToCheck = params.allocations.filter(
    (a) => a.bookingStatus !== "Released" && a.bookingStatus !== "Cancelled",
  );

  for (let i = 0; i < linesToCheck.length; i++) {
    const line = linesToCheck[i];
    const startDate = line.startDateTime.slice(0, 10);
    const endDate = line.endDateTime.slice(0, 10) || startDate;

    if (!startDate || !endDate || endDate < startDate) {
      conflicts.push({
        allocationId: line.id,
        resourceType: line.resourceType,
        resourceSource: line.resourceSource,
        resourceId: line.resourceId,
        resourceLabel: line.resourceLabel,
        requestedQty: line.quantity,
        availableQty: 0,
        capacityQty: 1,
        reason: `Invalid booking window for ${line.resourceLabel}: end date must be on or after start date.`,
        conflictingReferences: [],
      });
      continue;
    }

    // 1. STAFF VALIDATION
    if (line.resourceType === "Staff") {
      // Intra-project double booking check for the same person
      const duplicateInProject = linesToCheck.some(
        (other, idx) =>
          idx !== i &&
          other.resourceType === "Staff" &&
          other.resourceId === line.resourceId &&
          dateWindowsOverlap(startDate, endDate, other.startDateTime, other.endDateTime),
      );
      if (duplicateInProject) {
        conflicts.push({
          allocationId: line.id,
          resourceType: "Staff",
          resourceSource: line.resourceSource,
          resourceId: line.resourceId,
          resourceLabel: line.resourceLabel,
          requestedQty: 1,
          availableQty: 0,
          capacityQty: 1,
          reason: `${line.resourceLabel} is assigned twice during overlapping dates in this project.`,
          conflictingReferences: [params.projectId],
        });
        continue;
      }

      if (line.resourceSource === "CrewStaff") {
        const member = params.crewStaff.find((s) => s.id === line.resourceId);
        if (!member) {
          conflicts.push({
            allocationId: line.id,
            resourceType: "Staff",
            resourceSource: "CrewStaff",
            resourceId: line.resourceId,
            resourceLabel: line.resourceLabel,
            requestedQty: 1,
            availableQty: 0,
            capacityQty: 1,
            reason: `Crew profile ${line.resourceLabel} could not be found in Staff Directory.`,
            conflictingReferences: [],
          });
          continue;
        }
        if (member.recordStatus !== "Active" || member.availabilityStatus === "Unavailable") {
          conflicts.push({
            allocationId: line.id,
            resourceType: "Staff",
            resourceSource: "CrewStaff",
            resourceId: line.resourceId,
            resourceLabel: member.fullName,
            requestedQty: 1,
            availableQty: 0,
            capacityQty: 1,
            reason: `${member.fullName} (${member.staffCode}) is currently ${
              member.recordStatus !== "Active" ? "Inactive" : "Unavailable"
            }.`,
            conflictingReferences: [],
          });
          continue;
        }

        const crewOverlaps = params.crewAllocations.filter(
          (a) =>
            a.staffId === member.id &&
            a.projectId !== params.projectId &&
            !currentProjectLinkedCrewIds.has(a.id) &&
            (a.allocationStatus === "Assigned" || a.allocationStatus === "In Progress") &&
            dateWindowsOverlap(startDate, endDate, a.startDate, a.endDate),
        );
        const projectOverlaps = otherProjectAllocations.filter(
          (a) =>
            a.resourceType === "Staff" &&
            a.resourceId === member.id &&
            dateWindowsOverlap(startDate, endDate, a.startDateTime, a.endDateTime),
        );

        if (crewOverlaps.length > 0 || projectOverlaps.length > 0) {
          const refs = [
            ...crewOverlaps.map((c) => `${c.projectName} (${c.startDate}–${c.endDate})`),
            ...projectOverlaps.map((p) => `${p.projectId} (${p.startDateTime.slice(0, 10)}–${p.endDateTime.slice(0, 10)})`),
          ];
          conflicts.push({
            allocationId: line.id,
            resourceType: "Staff",
            resourceSource: "CrewStaff",
            resourceId: member.id,
            resourceLabel: member.fullName,
            requestedQty: 1,
            availableQty: 0,
            capacityQty: 1,
            reason: `${member.fullName} is already booked on ${refs[0]}.`,
            conflictingReferences: refs,
          });
        }
      } else {
        // Internal Employee
        const emp = params.internalEmployees.find((e) => e.employeeId === line.resourceId);
        if (!emp || emp.accountStatus === "Inactive") {
          conflicts.push({
            allocationId: line.id,
            resourceType: "Staff",
            resourceSource: "InternalEmployee",
            resourceId: line.resourceId,
            resourceLabel: line.resourceLabel,
            requestedQty: 1,
            availableQty: 0,
            capacityQty: 1,
            reason: `Internal employee ${line.resourceLabel} is inactive or missing.`,
            conflictingReferences: [],
          });
          continue;
        }
        const empOverlaps = otherProjectAllocations.filter(
          (a) =>
            a.resourceType === "Staff" &&
            a.resourceId === emp.employeeId &&
            dateWindowsOverlap(startDate, endDate, a.startDateTime, a.endDateTime),
        );
        if (empOverlaps.length > 0) {
          const refs = empOverlaps.map(
            (p) => `${p.projectId} (${p.startDateTime.slice(0, 10)}–${p.endDateTime.slice(0, 10)})`,
          );
          conflicts.push({
            allocationId: line.id,
            resourceType: "Staff",
            resourceSource: "InternalEmployee",
            resourceId: emp.employeeId,
            resourceLabel: emp.name,
            requestedQty: 1,
            availableQty: 0,
            capacityQty: 1,
            reason: `${emp.name} (${emp.employeeId}) is already provisionally/confirmed booked on ${refs[0]}.`,
            conflictingReferences: refs,
          });
        }
      }
      continue;
    }

    // 2. EQUIPMENT VALIDATION
    if (line.resourceType === "Equipment") {
      if (line.resourceSource === "InternalEquipment" || line.resourceSource === "EquipmentKit") {
        // Expand requested internal equipment quantities (including other overlapping lines in this project)
        const requiredItems = new Map<string, number>();

        const addLineRequirement = (
          src: ProjectResourceSource,
          resId: string,
          qty: number,
        ) => {
          if (src === "InternalEquipment") {
            requiredItems.set(resId, (requiredItems.get(resId) ?? 0) + qty);
          } else if (src === "EquipmentKit") {
            const kit = params.kits.find((k) => k.id === resId);
            if (kit) {
              for (const ki of kit.items) {
                requiredItems.set(
                  ki.internalEquipmentId,
                  (requiredItems.get(ki.internalEquipmentId) ?? 0) + ki.quantity * qty,
                );
              }
            }
          }
        };

        addLineRequirement(line.resourceSource, line.resourceId, line.quantity);
        if (requiredItems.size === 0) {
          conflicts.push({
            allocationId: line.id,
            resourceType: "Equipment",
            resourceSource: line.resourceSource,
            resourceId: line.resourceId,
            resourceLabel: line.resourceLabel,
            requestedQty: line.quantity,
            availableQty: 0,
            capacityQty: 0,
            reason: `Equipment or Kit "${line.resourceLabel}" was not found in inventory.`,
            conflictingReferences: [],
          });
          continue;
        }

        // Also include same-project overlapping allocations for the same physical inventory items
        const sameProjectOverlapDemand = new Map<string, number>();
        for (let j = 0; j < linesToCheck.length; j++) {
          if (j === i) continue;
          const other = linesToCheck[j];
          if (
            other.resourceType === "Equipment" &&
            (other.resourceSource === "InternalEquipment" || other.resourceSource === "EquipmentKit") &&
            dateWindowsOverlap(startDate, endDate, other.startDateTime, other.endDateTime)
          ) {
            if (other.resourceSource === "InternalEquipment") {
              sameProjectOverlapDemand.set(
                other.resourceId,
                (sameProjectOverlapDemand.get(other.resourceId) ?? 0) + other.quantity,
              );
            } else {
              const kit = params.kits.find((k) => k.id === other.resourceId);
              if (kit) {
                for (const ki of kit.items) {
                  sameProjectOverlapDemand.set(
                    ki.internalEquipmentId,
                    (sameProjectOverlapDemand.get(ki.internalEquipmentId) ?? 0) +
                      ki.quantity * other.quantity,
                  );
                }
              }
            }
          }
        }

        for (const [eqId, reqQtyForLine] of requiredItems.entries()) {
          const item = params.internalEquipment.find((eq) => eq.id === eqId);
          if (!item) {
            conflicts.push({
              allocationId: line.id,
              resourceType: "Equipment",
              resourceSource: line.resourceSource,
              resourceId: eqId,
              resourceLabel: line.resourceLabel,
              requestedQty: reqQtyForLine,
              availableQty: 0,
              capacityQty: 0,
              reason: `Equipment record (${eqId}) missing from internal inventory.`,
              conflictingReferences: [],
            });
            continue;
          }

          if (item.status === "Under Maintenance" || item.status === "Lost") {
            conflicts.push({
              allocationId: line.id,
              resourceType: "Equipment",
              resourceSource: line.resourceSource,
              resourceId: item.id,
              resourceLabel: item.name,
              requestedQty: reqQtyForLine,
              availableQty: 0,
              capacityQty: item.quantity,
              reason: `${item.name} (${item.code}) is marked "${item.status}" and cannot be allocated.`,
              conflictingReferences: [],
            });
            continue;
          }

          // Maintenance overlap check
          const overlappingMaint = params.equipmentMaintenance.filter(
            (m) =>
              m.internalEquipmentId === item.id &&
              (m.status === "Scheduled" || m.status === "In Progress") &&
              dateWindowsOverlap(
                startDate,
                endDate,
                m.serviceDate,
                m.completionDate || m.serviceDate,
              ),
          );
          if (overlappingMaint.length > 0) {
            conflicts.push({
              allocationId: line.id,
              resourceType: "Equipment",
              resourceSource: line.resourceSource,
              resourceId: item.id,
              resourceLabel: item.name,
              requestedQty: reqQtyForLine,
              availableQty: 0,
              capacityQty: item.quantity,
              reason: `${item.name} has scheduled maintenance (${overlappingMaint[0].issueTitle} on ${overlappingMaint[0].serviceDate}).`,
              conflictingReferences: overlappingMaint.map((m) => m.code),
            });
            continue;
          }

          // Count overlapping EquipmentBookings (excluding current project)
          const activeStatuses = new Set(["Booked", "Collected", "In Use"]);
          const countedBookingIds = new Set<string>();
          let externalBookedQty = 0;
          const refs: string[] = [];

          for (const b of params.equipmentBookings) {
            if (b.projectId === params.projectId || currentProjectLinkedEquipIds.has(b.id)) continue;
            if (!activeStatuses.has(b.status)) continue;
            if (
              !dateWindowsOverlap(
                startDate,
                endDate,
                b.usageStartDate,
                b.actualReturnedDate || b.usageEndDate,
              )
            ) {
              continue;
            }
            if (b.allocationType === "Internal" && b.internalEquipmentId === item.id) {
              externalBookedQty += b.quantity;
              countedBookingIds.add(b.id);
              refs.push(`${b.projectName} (${b.code})`);
            } else if (b.allocationType === "Kit" && b.kitId) {
              const kit = params.kits.find((k) => k.id === b.kitId);
              const ki = kit?.items.find((kItem) => kItem.internalEquipmentId === item.id);
              if (ki) {
                externalBookedQty += ki.quantity * b.quantity;
                countedBookingIds.add(b.id);
                refs.push(`${b.projectName} (${b.code})`);
              }
            }
          }

          // Count other projects' Provisional/Confirmed allocations not already represented in equipmentBookings
          for (const other of otherProjectAllocations) {
            if (other.resourceType !== "Equipment") continue;
            if (other.linkedEquipmentBookingId && countedBookingIds.has(other.linkedEquipmentBookingId)) {
              continue;
            }
            if (!dateWindowsOverlap(startDate, endDate, other.startDateTime, other.endDateTime)) {
              continue;
            }
            if (other.resourceSource === "InternalEquipment" && other.resourceId === item.id) {
              externalBookedQty += other.quantity;
              refs.push(`${other.projectId} (${other.bookingStatus})`);
            } else if (other.resourceSource === "EquipmentKit") {
              const kit = params.kits.find((k) => k.id === other.resourceId);
              const ki = kit?.items.find((kItem) => kItem.internalEquipmentId === item.id);
              if (ki) {
                externalBookedQty += ki.quantity * other.quantity;
                refs.push(`${other.projectId} (${other.bookingStatus})`);
              }
            }
          }

          const totalRequested = reqQtyForLine + (sameProjectOverlapDemand.get(item.id) ?? 0);
          const availableQty = Math.max(0, item.quantity - externalBookedQty);
          if (totalRequested > availableQty) {
            conflicts.push({
              allocationId: line.id,
              resourceType: "Equipment",
              resourceSource: line.resourceSource,
              resourceId: item.id,
              resourceLabel: item.name,
              requestedQty: totalRequested,
              availableQty,
              capacityQty: item.quantity,
              reason: `Insufficient "${item.name}" stock (${startDate} to ${endDate}): requested ${totalRequested}, only ${availableQty} of ${item.quantity} available.`,
              conflictingReferences: refs,
            });
          }
        }
      } else if (line.resourceSource === "SupplierCatalog") {
        const catItem = params.supplierCatalog.find((c) => c.id === line.resourceId);
        const supplier = catItem
          ? params.suppliers.find((s) => s.id === catItem.supplierId)
          : undefined;
        if (!catItem || !catItem.isActive || (supplier && supplier.status !== "Active")) {
          conflicts.push({
            allocationId: line.id,
            resourceType: "Equipment",
            resourceSource: "SupplierCatalog",
            resourceId: line.resourceId,
            resourceLabel: line.resourceLabel,
            requestedQty: line.quantity,
            availableQty: 0,
            capacityQty: 0,
            reason: `Supplier catalog item "${line.resourceLabel}" is inactive or unavailable.`,
            conflictingReferences: [],
          });
          continue;
        }

        let bookedQty = 0;
        const refs: string[] = [];

        for (const r of params.externalRentals) {
          if (r.projectId === params.projectId) continue;
          if (r.actualReturnDate) continue;
          if (
            (r.catalogItemId === catItem.id ||
              (r.supplierId === catItem.supplierId &&
                r.equipmentName.toLowerCase() === catItem.name.toLowerCase())) &&
            dateWindowsOverlap(startDate, endDate, r.receivingDate, r.expectedReturnDate)
          ) {
            bookedQty += r.quantity;
            refs.push(`${r.projectName} (${r.code})`);
          }
        }

        for (const other of otherProjectAllocations) {
          if (
            other.resourceSource === "SupplierCatalog" &&
            other.resourceId === catItem.id &&
            dateWindowsOverlap(startDate, endDate, other.startDateTime, other.endDateTime)
          ) {
            bookedQty += other.quantity;
            refs.push(`${other.projectId} (${other.bookingStatus})`);
          }
        }

        // Same-project duplicate demand
        for (let j = 0; j < linesToCheck.length; j++) {
          if (j === i) continue;
          const other = linesToCheck[j];
          if (
            other.resourceSource === "SupplierCatalog" &&
            other.resourceId === catItem.id &&
            dateWindowsOverlap(startDate, endDate, other.startDateTime, other.endDateTime)
          ) {
            bookedQty += other.quantity;
          }
        }

        const availableQty = Math.max(0, catItem.availableQuantity - bookedQty);
        if (line.quantity > availableQty) {
          conflicts.push({
            allocationId: line.id,
            resourceType: "Equipment",
            resourceSource: "SupplierCatalog",
            resourceId: catItem.id,
            resourceLabel: catItem.name,
            requestedQty: line.quantity,
            availableQty,
            capacityQty: catItem.availableQuantity,
            reason: `Supplier "${supplier?.name ?? "External"}" has only ${availableQty} of ${catItem.availableQuantity} unit(s) of "${catItem.name}" free for ${startDate} to ${endDate}.`,
            conflictingReferences: refs,
          });
        }
      }
      continue;
    }

    // 3. CHINAR SERVICES VALIDATION
    if (line.resourceType === "Services") {
      const srv = params.services.find((s) => s.id === line.resourceId);
      if (!srv || srv.status === "Inactive") {
        conflicts.push({
          allocationId: line.id,
          resourceType: "Services",
          resourceSource: "ChinarService",
          resourceId: line.resourceId,
          resourceLabel: line.resourceLabel,
          requestedQty: 1,
          availableQty: 0,
          capacityQty: 0,
          reason: `Service "${line.resourceLabel}" is marked Inactive in Chinar Services.`,
          conflictingReferences: [],
        });
        continue;
      }

      if (srv.status === "Busy") {
        warnings.push(`Service "${srv.name}" is currently marked Busy; verify slot scheduling.`);
      }

      const capacity = getServiceCapacity(srv);
      const countedIds = new Set<string>();
      let overlappingCount = 0;
      const refs: string[] = [];

      for (const sa of params.serviceAllocations) {
        if (sa.projectId === params.projectId || currentProjectLinkedServiceIds.has(sa.id)) {
          continue;
        }
        if (sa.serviceId !== srv.id) continue;
        if (sa.status !== "Scheduled" && sa.status !== "In Progress") continue;
        if (dateWindowsOverlap(startDate, endDate, sa.startDate, sa.endDate)) {
          overlappingCount += 1;
          countedIds.add(sa.id);
          refs.push(`${sa.projectName} (${sa.code})`);
        }
      }

      for (const other of otherProjectAllocations) {
        if (other.resourceSource !== "ChinarService" || other.resourceId !== srv.id) continue;
        if (
          other.linkedServiceAllocationId &&
          countedIds.has(other.linkedServiceAllocationId)
        ) {
          continue;
        }
        if (dateWindowsOverlap(startDate, endDate, other.startDateTime, other.endDateTime)) {
          overlappingCount += 1;
          refs.push(`${other.projectId} (${other.bookingStatus})`);
        }
      }

      // Same-project duplicate slot for same service
      for (let j = 0; j < linesToCheck.length; j++) {
        if (j === i) continue;
        const other = linesToCheck[j];
        if (
          other.resourceSource === "ChinarService" &&
          other.resourceId === srv.id &&
          dateWindowsOverlap(startDate, endDate, other.startDateTime, other.endDateTime)
        ) {
          overlappingCount += 1;
        }
      }

      if (overlappingCount + 1 > capacity) {
        conflicts.push({
          allocationId: line.id,
          resourceType: "Services",
          resourceSource: "ChinarService",
          resourceId: srv.id,
          resourceLabel: srv.name,
          requestedQty: 1,
          availableQty: Math.max(0, capacity - overlappingCount),
          capacityQty: capacity,
          reason: `Service capacity reached for "${srv.name}" (${overlappingCount}/${capacity} slots occupied between ${startDate} and ${endDate}).`,
          conflictingReferences: refs,
        });
      }
    }
  }

  return {
    valid: conflicts.length === 0,
    conflicts,
    warnings,
  };
}
