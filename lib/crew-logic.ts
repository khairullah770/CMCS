import {
  AllocationConflict,
  CrewAllocationStatus,
  CrewCurrency,
  CrewMilestoneItem,
  CrewPaymentModel,
  CrewPaymentRecord,
  CrewPaymentTransaction,
  CrewSettlementStatus,
  CrewStaffMember,
  ProjectCrewAllocation,
  StaffCurrencyTotals,
  StaffFinancialSummary,
} from "./crew-types";

export function deriveNextSequentialCode(existingCodes: string[], prefix: string, pad = 4): string {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^${escaped}(\\d+)$`, "i");
  let maxNum = 0;
  for (const code of existingCodes) {
    const match = code.trim().match(re);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(pad, "0")}`;
}

export function inclusiveDaysBetween(startDate: string, endDate: string): number {
  const s = new Date(`${startDate.slice(0, 10)}T00:00:00Z`).getTime();
  const e = new Date(`${endDate.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 1;
  return Math.max(1, Math.round((e - s) / 86400000) + 1);
}

export function calculateAllocationFee(input: {
  paymentModel: CrewPaymentModel;
  units: number;
  agreedRate: number;
  milestones?: CrewMilestoneItem[];
}): { units: number; agreedRate: number; estimatedTotalFee: number } {
  const cleanRate = Math.max(0, Number(input.agreedRate) || 0);
  if (input.paymentModel === "Fixed Project Fee") {
    return {
      units: 1,
      agreedRate: Number(cleanRate.toFixed(2)),
      estimatedTotalFee: Number(cleanRate.toFixed(2)),
    };
  }
  if (input.paymentModel === "Milestone-based") {
    const validMilestones = (input.milestones ?? []).filter((m) => Number(m.amount) >= 0);
    if (validMilestones.length > 0) {
      const sum = validMilestones.reduce((acc, m) => acc + (Number(m.amount) || 0), 0);
      return {
        units: validMilestones.length,
        agreedRate: Number((sum / validMilestones.length).toFixed(2)),
        estimatedTotalFee: Number(sum.toFixed(2)),
      };
    }
    const cleanUnits = Math.max(1, Number(input.units) || 1);
    return {
      units: cleanUnits,
      agreedRate: Number(cleanRate.toFixed(2)),
      estimatedTotalFee: Number((cleanUnits * cleanRate).toFixed(2)),
    };
  }
  const cleanUnits = Math.max(0.5, Number(input.units) || 1);
  return {
    units: cleanUnits,
    agreedRate: Number(cleanRate.toFixed(2)),
    estimatedTotalFee: Number((cleanUnits * cleanRate).toFixed(2)),
  };
}

export function checkCrewAllocationConflicts(input: {
  staff: CrewStaffMember | undefined;
  allocations: ProjectCrewAllocation[];
  staffId: string;
  startDate: string;
  endDate: string;
  excludeAllocationId?: string;
}): {
  eligible: boolean;
  blockingReason: string | null;
  warnings: string[];
  conflicts: AllocationConflict[];
} {
  const warnings: string[] = [];
  if (!input.staff) {
    return {
      eligible: false,
      blockingReason: "Selected staff member was not found in the directory.",
      warnings,
      conflicts: [],
    };
  }
  if (input.staff.recordStatus !== "Active") {
    return {
      eligible: false,
      blockingReason: `${input.staff.fullName} (${input.staff.staffCode}) is marked Inactive and cannot be allocated to a project.`,
      warnings,
      conflicts: [],
    };
  }
  if (input.staff.availabilityStatus === "Unavailable") {
    return {
      eligible: false,
      blockingReason: `${input.staff.fullName} (${input.staff.staffCode}) is currently marked Unavailable.`,
      warnings,
      conflicts: [],
    };
  }
  if (!input.startDate || !input.endDate || input.endDate < input.startDate) {
    return {
      eligible: false,
      blockingReason: "End date must be on or after the start date.",
      warnings,
      conflicts: [],
    };
  }

  const activeStatuses: CrewAllocationStatus[] = ["Assigned", "In Progress"];
  const overlapping = input.allocations.filter((a) => {
    if (a.id === input.excludeAllocationId) return false;
    if (a.staffId !== input.staffId) return false;
    if (!activeStatuses.includes(a.allocationStatus)) return false;
    return a.startDate <= input.endDate && a.endDate >= input.startDate;
  });

  if (overlapping.length > 0) {
    const conflicts: AllocationConflict[] = overlapping.map((a) => ({
      allocationId: a.id,
      allocationCode: a.allocationCode,
      projectId: a.projectId,
      projectName: a.projectName,
      responsibility: a.responsibility,
      startDate: a.startDate,
      endDate: a.endDate,
      allocationStatus: a.allocationStatus,
    }));
    const first = conflicts[0];
    return {
      eligible: false,
      blockingReason: `Date conflict: ${input.staff.fullName} is already allocated to "${first.projectName}" (${first.startDate} to ${first.endDate}).`,
      warnings,
      conflicts,
    };
  }

  return {
    eligible: true,
    blockingReason: null,
    warnings,
    conflicts: [],
  };
}

export function isAllocationEligibleForFinance(
  allocation: ProjectCrewAllocation,
  hasApprovedCommitment = false,
): boolean {
  if (allocation.allocationStatus === "Cancelled") return false;
  if (hasApprovedCommitment) return true;
  return (
    allocation.allocationStatus === "Completed" ||
    allocation.projectStatus.toLowerCase() === "completed"
  );
}

export function computeSettlementStatus(
  approvedAmount: number,
  paidAmount: number,
): CrewSettlementStatus {
  const cleanApproved = Number(approvedAmount) || 0;
  const cleanPaid = Number(paidAmount) || 0;
  if (cleanPaid <= 0) return "Unpaid";
  if (cleanApproved > 0 && cleanPaid >= cleanApproved - 0.005) return "Paid";
  return "Partially Paid";
}

export function computeRemainingBillableForAllocation(
  allocation: ProjectCrewAllocation,
  existingRecords: CrewPaymentRecord[],
): {
  totalAgreed: number;
  alreadySubmitted: number;
  remainingBillable: number;
} {
  const activeRecords = existingRecords.filter(
    (r) =>
      r.allocationId === allocation.id &&
      r.verificationStatus !== "Rejected" &&
      r.approvalStatus !== "Rejected",
  );
  const alreadySubmitted = activeRecords.reduce(
    (sum, r) => sum + (Number(r.requestedAmount) || 0),
    0,
  );
  const totalAgreed = Number(allocation.estimatedTotalFee) || 0;
  return {
    totalAgreed,
    alreadySubmitted: Number(alreadySubmitted.toFixed(2)),
    remainingBillable: Number(Math.max(0, totalAgreed - alreadySubmitted).toFixed(2)),
  };
}

export function calculateStaffFinancialSummary(
  staffId: string,
  allocations: ProjectCrewAllocation[],
  paymentRecords: CrewPaymentRecord[],
): StaffFinancialSummary {
  const staffAllocations = allocations.filter((a) => a.staffId === staffId && a.allocationStatus !== "Cancelled");
  const staffRecords = paymentRecords.filter((r) => r.staffId === staffId);

  const currencies = new Set<CrewCurrency>();
  staffAllocations.forEach((a) => currencies.add(a.currency));
  staffRecords.forEach((r) => currencies.add(r.currency));

  const totalsByCurrency: StaffCurrencyTotals[] = Array.from(currencies).map((currency) => {
    const agreedFeeTotal = staffAllocations
      .filter((a) => a.currency === currency)
      .reduce((sum, a) => sum + (Number(a.estimatedTotalFee) || 0), 0);

    const approvedRecords = staffRecords.filter(
      (r) => r.currency === currency && r.approvalStatus === "Approved",
    );
    const approvedTotal = approvedRecords.reduce(
      (sum, r) => sum + (Number(r.approvedAmount) || 0),
      0,
    );
    const paidTotal = approvedRecords.reduce(
      (sum, r) =>
        sum +
        (r.transactions && r.transactions.length > 0
          ? r.transactions.reduce((tSum, tx: CrewPaymentTransaction) => tSum + (Number(tx.amount) || 0), 0)
          : Number(r.paidAmount) || 0),
      0,
    );
    const outstandingTotal = Math.max(0, approvedTotal - paidTotal);

    return {
      currency,
      agreedFeeTotal: Number(agreedFeeTotal.toFixed(2)),
      approvedTotal: Number(approvedTotal.toFixed(2)),
      paidTotal: Number(paidTotal.toFixed(2)),
      outstandingTotal: Number(outstandingTotal.toFixed(2)),
    };
  });

  return {
    staffId,
    totalAllocations: staffAllocations.length,
    completedAllocations: staffAllocations.filter((a) => a.allocationStatus === "Completed").length,
    activeAllocations: staffAllocations.filter(
      (a) => a.allocationStatus === "Assigned" || a.allocationStatus === "In Progress",
    ).length,
    paymentRecordsCount: staffRecords.length,
    totalsByCurrency,
  };
}

export function formatCrewMoney(amount: number, currency: CrewCurrency = "AFN"): string {
  const value = Number(amount) || 0;
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
  return `${currency} ${formatted}`;
}

export function escapeCrewCsvCell(value: unknown): string {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
