import {
  BookingConflictDetail,
  EquipmentBooking,
  EquipmentKit,
  ExternalRentalTransaction,
  InternalEquipmentItem,
  RentalPaymentRecord,
  RentalPaymentStatus,
} from "./equipment-types";

/**
 * Computes rental duration in whole days (inclusive of receiving day or minimum 1 day).
 * Uses receiving -> (actualReturnDate || expectedReturnDate).
 */
export function calculateRentalDays(
  receivingDate: string,
  expectedReturnDate: string,
  actualReturnDate?: string,
): number {
  const start = Date.parse(receivingDate);
  const endStr = actualReturnDate && actualReturnDate.trim() ? actualReturnDate : expectedReturnDate;
  const end = Date.parse(endStr);
  if (Number.isNaN(start) || Number.isNaN(end)) return 1;
  const diffDays = Math.round((end - start) / (1000 * 60 * 60 * 24));
  // Inclusive day billing when same day -> 1 day; otherwise diffDays + 1 or minimum 1
  return Math.max(1, diffDays + 1);
}

/**
 * Pure deterministic rental financials calculation.
 * Refundable security deposits are kept strictly separate from actual rental expense.
 */
export function calculateRentalFinancials(params: {
  quantity: number;
  dailyRate: number;
  receivingDate: string;
  expectedReturnDate: string;
  actualReturnDate?: string;
  additionalCharges?: number;
  payments?: RentalPaymentRecord[];
  initialAmountPaid?: number;
}) {
  const quantity = Math.max(1, Number(params.quantity) || 1);
  const dailyRate = Math.max(0, Number(params.dailyRate) || 0);
  const durationDays = calculateRentalDays(
    params.receivingDate,
    params.expectedReturnDate,
    params.actualReturnDate,
  );
  const baseRentalCost = Math.round(quantity * dailyRate * durationDays * 100) / 100;
  const additionalCharges = Math.max(0, Number(params.additionalCharges) || 0);
  const totalRentalExpense = Math.round((baseRentalCost + additionalCharges) * 100) / 100;

  let amountPaid = Number(params.initialAmountPaid ?? 0);
  if (params.payments && params.payments.length > 0) {
    amountPaid = params.payments.reduce((sum, p) => {
      if (p.paymentType === "Rental Payment" || p.paymentType === "Additional Charge") {
        return sum + Number(p.amount || 0);
      }
      return sum;
    }, 0);
  }
  amountPaid = Math.round(Math.max(0, amountPaid) * 100) / 100;

  const remainingBalance = Math.round(Math.max(0, totalRentalExpense - amountPaid) * 100) / 100;
  const paymentStatus = derivePaymentStatus(totalRentalExpense, amountPaid);

  return {
    durationDays,
    baseRentalCost,
    additionalCharges,
    totalRentalExpense,
    amountPaid,
    remainingBalance,
    paymentStatus,
  };
}

export function derivePaymentStatus(
  totalRentalExpense: number,
  amountPaid: number,
): RentalPaymentStatus {
  if (totalRentalExpense <= 0) return "Paid";
  if (amountPaid <= 0) return "Unpaid";
  if (amountPaid >= totalRentalExpense) return "Paid";
  return "Partially Paid";
}

export function deriveNextSequentialCode(prefix: string, existingCodes: string[], width = 4): string {
  const highest = existingCodes.reduce((max, code) => {
    const match = code.replace(prefix, "").match(/\d+/);
    const num = match ? Number(match[0]) : 0;
    return Number.isFinite(num) ? Math.max(max, num) : max;
  }, 0);
  return `${prefix}${String(highest + 1).padStart(width, "0")}`;
}

export function datesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): boolean {
  if (!startA || !endA || !startB || !endB) return false;
  return startA <= endB && endA >= startB;
}

/**
 * Expands a booking request (either single Internal item or an Equipment Kit)
 * and checks physical inventory availability across all active overlapping bookings.
 * Kits NEVER count as separate inventory; they resolve down to underlying internal items.
 */
export function checkInternalBookingAvailability(params: {
  allocationType: "Internal" | "Kit" | "External";
  internalEquipmentId?: string;
  kitId?: string;
  requestedQuantity: number;
  usageStartDate: string;
  usageEndDate: string;
  excludeBookingId?: string;
  internalEquipment: InternalEquipmentItem[];
  kits: EquipmentKit[];
  bookings: EquipmentBooking[];
}): { available: boolean; conflicts: BookingConflictDetail[] } {
  if (params.allocationType === "External") {
    return { available: true, conflicts: [] };
  }

  const requiredMap = new Map<string, number>();

  if (params.allocationType === "Internal" && params.internalEquipmentId) {
    requiredMap.set(params.internalEquipmentId, Math.max(1, params.requestedQuantity));
  } else if (params.allocationType === "Kit" && params.kitId) {
    const kit = params.kits.find((k) => k.id === params.kitId);
    if (!kit) {
      return {
        available: false,
        conflicts: [
          {
            equipmentId: params.kitId,
            equipmentName: "Unknown Rate Card",
            requestedQty: params.requestedQuantity,
            totalOwnedQty: 0,
            alreadyBookedQty: 0,
            availableQty: 0,
            reason: "Selected rate card does not exist.",
            conflictingBookings: [],
          },
        ],
      };
    }
    for (const kitItem of kit.items) {
      const prev = requiredMap.get(kitItem.internalEquipmentId) ?? 0;
      requiredMap.set(
        kitItem.internalEquipmentId,
        prev + kitItem.quantity * Math.max(1, params.requestedQuantity),
      );
    }
  }

  if (requiredMap.size === 0) {
    return { available: false, conflicts: [] };
  }

  // Build map of active bookings' demand per internalEquipmentId for the requested date window
  const activeStatuses = new Set(["Booked", "Collected", "In Use"]);
  const overlappingBookings = params.bookings.filter(
    (b) =>
      b.id !== params.excludeBookingId &&
      activeStatuses.has(b.status) &&
      datesOverlap(
        params.usageStartDate,
        params.usageEndDate,
        b.usageStartDate,
        b.actualReturnedDate || b.usageEndDate,
      ),
  );

  const conflicts: BookingConflictDetail[] = [];

  for (const [equipmentId, requestedQty] of requiredMap.entries()) {
    const item = params.internalEquipment.find((eq) => eq.id === equipmentId);
    if (!item) {
      conflicts.push({
        equipmentId,
        equipmentName: "Missing equipment record",
        requestedQty,
        totalOwnedQty: 0,
        alreadyBookedQty: 0,
        availableQty: 0,
        reason: "Equipment item could not be found in internal inventory.",
        conflictingBookings: [],
      });
      continue;
    }

    if (item.status === "Under Maintenance" || item.status === "Lost") {
      conflicts.push({
        equipmentId: item.id,
        equipmentName: item.name,
        requestedQty,
        totalOwnedQty: item.quantity,
        alreadyBookedQty: item.quantity,
        availableQty: 0,
        reason: `${item.name} is currently marked "${item.status}" and cannot be booked.`,
        conflictingBookings: [],
      });
      continue;
    }

    let alreadyBookedQty = 0;
    const conflictingBookings: BookingConflictDetail["conflictingBookings"] = [];

    for (const booking of overlappingBookings) {
      let consumedQty = 0;
      if (booking.allocationType === "Internal" && booking.internalEquipmentId === equipmentId) {
        consumedQty = booking.quantity;
      } else if (booking.allocationType === "Kit" && booking.kitId) {
        const kit = params.kits.find((k) => k.id === booking.kitId);
        const kitEntry = kit?.items.find((ki) => ki.internalEquipmentId === equipmentId);
        if (kitEntry) {
          consumedQty = kitEntry.quantity * booking.quantity;
        }
      }

      if (consumedQty > 0) {
        alreadyBookedQty += consumedQty;
        conflictingBookings.push({
          bookingCode: booking.code,
          projectName: booking.projectName,
          usageStartDate: booking.usageStartDate,
          usageEndDate: booking.usageEndDate,
          quantity: consumedQty,
        });
      }
    }

    const availableQty = Math.max(0, item.quantity - alreadyBookedQty);
    if (requestedQty > availableQty) {
      conflicts.push({
        equipmentId: item.id,
        equipmentName: item.name,
        requestedQty,
        totalOwnedQty: item.quantity,
        alreadyBookedQty,
        availableQty,
        reason: `Requested ${requestedQty} unit(s), but only ${availableQty} of ${item.quantity} unit(s) available for ${params.usageStartDate} to ${params.usageEndDate}.`,
        conflictingBookings,
      });
    }
  }

  return {
    available: conflicts.length === 0,
    conflicts,
  };
}

/**
 * Computes real-time available unit count for an internal item for a reference date (defaults to today).
 */
export function getAvailableUnitsForDate(
  item: InternalEquipmentItem,
  bookings: EquipmentBooking[],
  kits: EquipmentKit[],
  targetDate = new Date().toISOString().slice(0, 10),
): { availableUnits: number; bookedUnits: number } {
  if (item.status === "Under Maintenance" || item.status === "Lost") {
    return { availableUnits: 0, bookedUnits: 0 };
  }
  const activeStatuses = new Set(["Booked", "Collected", "In Use"]);
  let bookedUnits = 0;
  for (const booking of bookings) {
    if (!activeStatuses.has(booking.status)) continue;
    if (!datesOverlap(targetDate, targetDate, booking.usageStartDate, booking.actualReturnedDate || booking.usageEndDate)) {
      continue;
    }
    if (booking.allocationType === "Internal" && booking.internalEquipmentId === item.id) {
      bookedUnits += booking.quantity;
    } else if (booking.allocationType === "Kit" && booking.kitId) {
      const kit = kits.find((k) => k.id === booking.kitId);
      const entry = kit?.items.find((ki) => ki.internalEquipmentId === item.id);
      if (entry) bookedUnits += entry.quantity * booking.quantity;
    }
  }
  return {
    availableUnits: Math.max(0, item.quantity - bookedUnits),
    bookedUnits,
  };
}

export function formatCurrency(amount: number, currency = "USD"): string {
  const symbol = currency === "AFN" ? "AFN " : "$";
  return `${symbol}${Number(amount || 0).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function escapeCsvCell(value: string | number | boolean | undefined | null): string {
  const str = value === undefined || value === null ? "" : String(value);
  return `"${str.replace(/"/g, '""')}"`;
}

export function summarizeSupplierBalances(
  rentals: ExternalRentalTransaction[],
  supplierId: string,
) {
  const list = rentals.filter((r) => r.supplierId === supplierId);
  return list.reduce(
    (acc, r) => {
      acc.rentalCount += 1;
      acc.totalExpense += r.totalRentalExpense;
      acc.totalPaid += r.amountPaid;
      acc.outstandingBalance += r.remainingBalance;
      if (r.securityDepositStatus === "Held") {
        acc.heldDeposits += r.securityDeposit;
      }
      return acc;
    },
    {
      rentalCount: 0,
      totalExpense: 0,
      totalPaid: 0,
      outstandingBalance: 0,
      heldDeposits: 0,
    },
  );
}
