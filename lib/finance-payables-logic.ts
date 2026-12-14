import {
  CrewCommitmentStatus,
  CrewMemberCurrencySummary,
  CrewMemberFinancialHistoryItem,
  CrewMemberFinancialHistorySummary,
  CrewPayableCommitment,
  PayableCurrency,
  SupplierCommitmentStatus,
  SupplierCurrencyBalanceSummary,
  SupplierInvoiceRecord,
  SupplierPayableCommitment,
  SupplierPayableLedgerSummary,
  SupplierPayableTransaction,
  SupplierPaymentStatus,
} from "./finance-payables-types";
import { CrewCurrency, CrewPaymentRecord, CrewStaffMember } from "./crew-types";

export function round2(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function formatPayableMoney(amount: number, currency: PayableCurrency = "USD"): string {
  const num = Number(amount) || 0;
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num);
  return currency === "AFN" ? `AFN ${formatted}` : `$${formatted}`;
}

export function derivePayableSequentialCode(
  existingCodes: string[],
  prefix: string,
  pad = 4,
): string {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^${escaped}(\\d+)$`, "i");
  let maxNum = 0;
  for (const code of existingCodes) {
    const match = String(code || "").trim().match(re);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(pad, "0")}`;
}

export function computeSupplierPaymentStatus(
  totalExpense: number,
  paidAmount: number,
): SupplierPaymentStatus {
  const exp = round2(Math.max(0, totalExpense));
  const paid = round2(Math.max(0, paidAmount));
  if (paid <= 0) return "Unpaid";
  if (exp > 0 && paid >= exp - 0.005) return "Paid";
  return "Partially Paid";
}

export function computeSupplierCommitmentStatus(
  committedAmount: number,
  invoicedAmount: number,
  currentStatus: SupplierCommitmentStatus,
): SupplierCommitmentStatus {
  if (currentStatus === "Cancelled") return "Cancelled";
  const comm = round2(Math.max(0, committedAmount));
  const inv = round2(Math.max(0, invoicedAmount));
  if (inv <= 0) return "Committed";
  if (comm > 0 && inv >= comm - 0.005) return "Invoiced";
  return "Partially Invoiced";
}

/**
 * Pure deterministic recalculation for a supplier payable commitment.
 * Refundable security deposits are kept strictly isolated from rental expenses & payments.
 */
export function recalculateSupplierCommitment(
  commitment: SupplierPayableCommitment,
  invoices: SupplierInvoiceRecord[],
  transactions: SupplierPayableTransaction[],
): SupplierPayableCommitment {
  const linkedInvoices = invoices.filter(
    (inv) =>
      inv.commitmentId === commitment.id &&
      inv.verificationStatus !== "Rejected" &&
      inv.approvalStatus !== "Rejected",
  );
  const linkedTx = transactions.filter((t) => t.commitmentId === commitment.id);

  const additionalChargesFromInvoices = round2(
    linkedInvoices.reduce((s, inv) => s + (Number(inv.additionalCharges) || 0), 0),
  );
  const effectiveAdditionalCharges = Math.max(
    round2(commitment.additionalCharges || 0),
    additionalChargesFromInvoices,
  );
  const totalRentalExpense = round2(
    Math.max(0, (Number(commitment.committedAmount) || 0) + effectiveAdditionalCharges),
  );

  const invoicedAmount = round2(
    linkedInvoices.reduce(
      (s, inv) => s + (Number(inv.amount) || 0) + (Number(inv.additionalCharges) || 0),
      0,
    ),
  );

  const paidAmount = round2(
    linkedTx
      .filter(
        (t) =>
          t.transactionType === "Rental Payment" ||
          t.transactionType === "Invoice Payment" ||
          t.transactionType === "Deposit Applied",
      )
      .reduce((s, t) => s + (Number(t.amount) || 0), 0),
  );

  const depositHeld = round2(
    linkedTx
      .filter((t) => t.transactionType === "Security Deposit Held")
      .reduce((s, t) => s + (Number(t.amount) || 0), 0),
  );

  const depositRefunded = round2(
    linkedTx
      .filter((t) => t.transactionType === "Security Deposit Refunded")
      .reduce((s, t) => s + (Number(t.amount) || 0), 0),
  );

  const depositApplied = round2(
    linkedTx
      .filter((t) => t.transactionType === "Deposit Applied")
      .reduce((s, t) => s + (Number(t.amount) || 0), 0),
  );

  const netDepositHeld = round2(Math.max(0, depositHeld - depositRefunded - depositApplied));
  const outstandingBalance = round2(Math.max(0, totalRentalExpense - paidAmount));

  return {
    ...commitment,
    additionalCharges: effectiveAdditionalCharges,
    totalRentalExpense,
    invoicedAmount,
    paidAmount,
    outstandingBalance,
    depositHeld,
    depositRefunded,
    depositApplied,
    netDepositHeld,
    commitmentStatus: computeSupplierCommitmentStatus(
      totalRentalExpense,
      invoicedAmount,
      commitment.commitmentStatus,
    ),
    paymentStatus: computeSupplierPaymentStatus(totalRentalExpense, paidAmount),
  };
}

export function summarizeSupplierPayablesBySupplier(
  commitments: SupplierPayableCommitment[],
): SupplierPayableLedgerSummary[] {
  const bySup = new Map<
    string,
    {
      supplierId: string;
      supplierName: string;
      items: SupplierPayableCommitment[];
    }
  >();

  for (const c of commitments) {
    if (c.commitmentStatus === "Cancelled") continue;
    const entry = bySup.get(c.supplierId) ?? {
      supplierId: c.supplierId,
      supplierName: c.supplierName,
      items: [],
    };
    entry.items.push(c);
    bySup.set(c.supplierId, entry);
  }

  return Array.from(bySup.values()).map((sup) => {
    const currencies = Array.from(new Set(sup.items.map((i) => i.currency)));
    const byCurrency: SupplierCurrencyBalanceSummary[] = currencies.map((currency) => {
      const rows = sup.items.filter((i) => i.currency === currency);
      return {
        currency,
        commitmentCount: rows.length,
        totalCommitted: round2(rows.reduce((s, r) => s + r.committedAmount, 0)),
        totalRentalExpense: round2(rows.reduce((s, r) => s + r.totalRentalExpense, 0)),
        totalInvoiced: round2(rows.reduce((s, r) => s + r.invoicedAmount, 0)),
        totalPaid: round2(rows.reduce((s, r) => s + r.paidAmount, 0)),
        outstandingBalance: round2(rows.reduce((s, r) => s + r.outstandingBalance, 0)),
        depositHeldTotal: round2(rows.reduce((s, r) => s + r.depositHeld, 0)),
        depositRefundedTotal: round2(rows.reduce((s, r) => s + r.depositRefunded, 0)),
        netDepositHeld: round2(rows.reduce((s, r) => s + r.netDepositHeld, 0)),
      };
    });
    return {
      supplierId: sup.supplierId,
      supplierName: sup.supplierName,
      byCurrency,
    };
  });
}

/**
 * Recalculates a CrewPayableCommitment from linked CrewPaymentRecords (Advances, Vouchers, External Invoices).
 */
export function recalculateCrewCommitment(
  commitment: CrewPayableCommitment,
  paymentRecords: CrewPaymentRecord[],
): CrewPayableCommitment {
  const linked = paymentRecords.filter(
    (r) =>
      (r.allocationId === commitment.crewAllocationId ||
        r.allocationId === commitment.projectAllocationId ||
        (r.projectId === commitment.projectId && r.staffId === commitment.staffId)) &&
      r.verificationStatus !== "Rejected" &&
      r.approvalStatus !== "Rejected",
  );

  const requestedTotal = round2(
    linked.reduce((s, r) => s + (Number(r.requestedAmount) || 0), 0),
  );
  const approvedRecords = linked.filter((r) => r.approvalStatus === "Approved");
  const approvedPayable = round2(
    approvedRecords.reduce((s, r) => s + (Number(r.approvedAmount) || 0), 0),
  );
  const advancesRequested = round2(
    linked
      .filter((r) => r.recordType === "Advance")
      .reduce((s, r) => s + (Number(r.requestedAmount) || 0), 0),
  );
  const advancesPaid = round2(
    approvedRecords
      .filter((r) => r.recordType === "Advance")
      .reduce((s, r) => s + (Number(r.paidAmount) || 0), 0),
  );
  const invoicesVouchersPaid = round2(
    approvedRecords
      .filter((r) => r.recordType !== "Advance")
      .reduce((s, r) => s + (Number(r.paidAmount) || 0), 0),
  );
  const totalPaid = round2(advancesPaid + invoicesVouchersPaid);
  const approvedOutstanding = round2(Math.max(0, approvedPayable - totalPaid));
  const uncommittedFeeRemaining = round2(Math.max(0, commitment.agreedFee - requestedTotal));

  let commitmentStatus: CrewCommitmentStatus = commitment.commitmentStatus;
  if (commitmentStatus !== "Cancelled") {
    if (commitment.agreedFee > 0 && totalPaid >= commitment.agreedFee - 0.005) {
      commitmentStatus = "Settled";
    } else if (approvedPayable > 0 || requestedTotal > 0) {
      commitmentStatus = "Active";
    } else {
      commitmentStatus = "Committed";
    }
  }

  let paymentStatus: SupplierPaymentStatus = "Unpaid";
  if (totalPaid > 0) {
    paymentStatus =
      commitment.agreedFee > 0 && totalPaid >= commitment.agreedFee - 0.005
        ? "Paid"
        : "Partially Paid";
  }

  return {
    ...commitment,
    requestedTotal,
    approvedPayable,
    advancesRequested,
    advancesPaid,
    invoicesVouchersPaid,
    totalPaid,
    approvedOutstanding,
    uncommittedFeeRemaining,
    commitmentStatus,
    paymentStatus,
  };
}

/**
 * Builds complete per-crew cross-project financial history from commitments & payment records.
 */
export function buildCrewFinancialHistory(
  staffList: CrewStaffMember[],
  commitments: CrewPayableCommitment[],
  paymentRecords: CrewPaymentRecord[],
): CrewMemberFinancialHistorySummary[] {
  return staffList.map((member) => {
    const memberCommitments = commitments
      .filter((c) => c.staffId === member.id && c.commitmentStatus !== "Cancelled")
      .map((c) => recalculateCrewCommitment(c, paymentRecords));

    const memberRecords = paymentRecords.filter((r) => r.staffId === member.id);

    const currencies = Array.from(
      new Set<CrewCurrency>([
        ...memberCommitments.map((c) => c.currency),
        ...memberRecords.map((r) => r.currency),
      ]),
    );

    const byCurrency: CrewMemberCurrencySummary[] = currencies.map((currency) => {
      const cRows = memberCommitments.filter((c) => c.currency === currency);
      const rRows = memberRecords.filter(
        (r) =>
          r.currency === currency &&
          r.verificationStatus !== "Rejected" &&
          r.approvalStatus !== "Rejected",
      );
      const approvedR = rRows.filter((r) => r.approvalStatus === "Approved");

      const agreedFees = round2(cRows.reduce((s, c) => s + c.agreedFee, 0));
      const approvedPayables = round2(
        approvedR.reduce((s, r) => s + (Number(r.approvedAmount) || 0), 0),
      );
      const advancesPaid = round2(
        approvedR
          .filter((r) => r.recordType === "Advance")
          .reduce((s, r) => s + (Number(r.paidAmount) || 0), 0),
      );
      const vouchersInvoicesPaid = round2(
        approvedR
          .filter((r) => r.recordType !== "Advance")
          .reduce((s, r) => s + (Number(r.paidAmount) || 0), 0),
      );
      const totalPaid = round2(advancesPaid + vouchersInvoicesPaid);
      const outstandingApproved = round2(Math.max(0, approvedPayables - totalPaid));
      const requestedTotal = round2(
        rRows.reduce((s, r) => s + (Number(r.requestedAmount) || 0), 0),
      );
      const unbilledAgreed = round2(Math.max(0, agreedFees - requestedTotal));

      return {
        currency,
        agreedFees,
        approvedPayables,
        advancesPaid,
        vouchersInvoicesPaid,
        totalPaid,
        outstandingApproved,
        unbilledAgreed,
      };
    });

    const items: CrewMemberFinancialHistoryItem[] = memberCommitments.map((c) => {
      const recs = memberRecords.filter(
        (r) =>
          r.allocationId === c.crewAllocationId ||
          r.allocationId === c.projectAllocationId ||
          (r.projectId === c.projectId && r.staffId === c.staffId),
      );
      return {
        commitmentId: c.id,
        commitmentCode: c.commitmentCode,
        projectId: c.projectId,
        projectName: c.projectName,
        allocationCode: c.allocationCode,
        responsibility: c.responsibility,
        startDate: c.startDate,
        endDate: c.endDate,
        paymentModel: c.paymentModel,
        currency: c.currency,
        agreedFee: c.agreedFee,
        approvedPayable: c.approvedPayable,
        advancesPaid: c.advancesPaid,
        totalPaid: c.totalPaid,
        outstandingApproved: c.approvedOutstanding,
        commitmentStatus: c.commitmentStatus,
        paymentStatus: c.paymentStatus,
        records: recs,
      };
    });

    const projectSet = new Set([
      ...memberCommitments.map((c) => c.projectId),
      ...memberRecords.map((r) => r.projectId),
    ]);

    return {
      staffId: member.id,
      staffCode: member.staffCode,
      staffName: member.fullName,
      staffType: member.staffType,
      staffDesignation: member.designation,
      projectCount: projectSet.size,
      recordCount: memberRecords.length,
      byCurrency,
      items,
    };
  });
}
