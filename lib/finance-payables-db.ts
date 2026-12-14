import { randomUUID } from "crypto";
import type { PoolClient } from "pg";
import { db, isDatabaseConfigured, query } from "./db";
import { projectsSeed } from "./dummy-data/mock-data";
import { getCrewMemoryStore } from "./crew-db";
import { getEquipmentMemoryStore } from "./equipment-db";
import { computeAllocationLineTotals } from "./project-logic";
import { ProjectResourceAllocation } from "./project-types";
import { Project } from "./types";
import {
  CrewMemberFinancialHistorySummary,
  CrewPayableCommitment,
  FinancePayablesAuditEntry,
  FinancePayablesWorkspaceState,
  PayableCurrency,
  SupplierInvoiceRecord,
  SupplierPayableCommitment,
  SupplierPayableLedgerSummary,
  SupplierPayableTransaction,
} from "./finance-payables-types";
import {
  buildCrewFinancialHistory,
  derivePayableSequentialCode,
  recalculateCrewCommitment,
  recalculateSupplierCommitment,
  round2,
  summarizeSupplierPayablesBySupplier,
} from "./finance-payables-logic";

export class FinancePayablesError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const globalForPayables = globalThis as typeof globalThis & {
  __cmcsFinancePayablesStore?: FinancePayablesWorkspaceState;
  __cmcsFinancePayablesQueue?: Promise<unknown>;
};

let pgUnavailable = false;
let pgSeedAttempted = false;

function isPostgresConfigured(): boolean {
  return !pgUnavailable && isDatabaseConfigured();
}

function isConnectionFailure(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    code === "EAI_AGAIN" ||
    code === "ENOTFOUND" ||
    code === "ECONNREFUSED" ||
    code === "ETIMEDOUT" ||
    code === "42P01" ||
    msg.includes("EAI_AGAIN") ||
    msg.includes("ENOTFOUND") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("does not exist")
  );
}

async function withPayablesLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = globalForPayables.__cmcsFinancePayablesQueue ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  globalForPayables.__cmcsFinancePayablesQueue = prev.then(() => current, () => current);
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function nowIso(): string {
  return new Date().toISOString();
}

function buildInitialFinancePayablesState(): FinancePayablesWorkspaceState {
  const crewStore = getCrewMemoryStore();

  // Seed initial Supplier Payable Commitments ONLY for Approved projects
  const seedSupplierCommitments: SupplierPayableCommitment[] = [
    {
      id: "spc-seed-0001",
      commitmentCode: "SPC-0001",
      projectId: "PRJ-2026-0036",
      projectName: "Herat Cultural Heritage Series",
      projectAllocationId: "pra-seed-0036-sup",
      allocationCode: "PRA-0001",
      supplierId: "SUP-002",
      supplierName: "Motion Tech Equipment",
      catalogItemId: "SCAT-002",
      equipmentName: "DJI Ronin 4D Gimbal",
      quantity: 1,
      unitType: "Per Day",
      unitRate: 2000,
      startDate: "2026-10-12",
      endDate: "2026-10-17",
      durationUnits: 6,
      currency: "USD",
      exchangeRate: 70,
      committedAmount: 12000,
      additionalCharges: 0,
      totalRentalExpense: 12000,
      invoicedAmount: 12000,
      paidAmount: 6000,
      outstandingBalance: 6000,
      depositHeld: 1500,
      depositRefunded: 0,
      depositApplied: 0,
      netDepositHeld: 1500,
      commitmentStatus: "Invoiced",
      paymentStatus: "Partially Paid",
      notes: "Committed upon CEO approval of Herat Cultural Heritage Series. Refundable deposit held separately.",
      createdBy: "Ahmad Khan",
      createdAt: "2026-09-18",
      updatedAt: "2026-10-12",
    },
    {
      id: "spc-seed-0002",
      commitmentCode: "SPC-0002",
      projectId: "PRJ-2026-0048",
      projectName: "Sports Event Live Stream",
      projectAllocationId: "pra-seed-0048-sup",
      allocationCode: "PRA-0002",
      supplierId: "SUP-004",
      supplierName: "Audio Pro Kabul",
      catalogItemId: "SCAT-004",
      equipmentName: "Sennheiser Wireless Mic System",
      quantity: 2,
      unitType: "Per Day",
      unitRate: 28000,
      startDate: "2026-10-20",
      endDate: "2026-10-24",
      durationUnits: 5,
      currency: "AFN",
      exchangeRate: 70,
      committedAmount: 280000,
      additionalCharges: 0,
      totalRentalExpense: 280000,
      invoicedAmount: 0,
      paidAmount: 0,
      outstandingBalance: 280000,
      depositHeld: 0,
      depositRefunded: 0,
      depositApplied: 0,
      netDepositHeld: 0,
      commitmentStatus: "Committed",
      paymentStatus: "Unpaid",
      notes: "Approved project payable commitment awaiting supplier invoice.",
      createdBy: "Ahmad Khan",
      createdAt: "2026-09-28",
      updatedAt: "2026-09-28",
    },
  ];

  const seedSupplierInvoices: SupplierInvoiceRecord[] = [
    {
      id: "sinv-seed-0001",
      invoiceCode: "SINV-0001",
      commitmentId: "spc-seed-0001",
      commitmentCode: "SPC-0001",
      supplierId: "SUP-002",
      supplierName: "Motion Tech Equipment",
      projectId: "PRJ-2026-0036",
      projectName: "Herat Cultural Heritage Series",
      invoiceNumber: "MTE-INV-2026-410",
      invoiceDate: "2026-10-12",
      dueDate: "2026-10-27",
      currency: "USD",
      amount: 12000,
      additionalCharges: 0,
      totalAmount: 12000,
      paidAmount: 6000,
      outstandingAmount: 6000,
      verificationStatus: "Verified",
      approvalStatus: "Approved",
      paymentStatus: "Partially Paid",
      attachmentName: "mte-inv-410.pdf",
      notes: "6-day gimbal rental invoice verified against dispatch schedule.",
      rejectionReason: "",
      submittedBy: "Farid Ahmad",
      verifiedBy: "Farid Ahmad",
      approvedBy: "Ahmad Khan",
      createdAt: "2026-10-12",
      updatedAt: "2026-10-12",
    },
  ];

  const seedSupplierTransactions: SupplierPayableTransaction[] = [
    {
      id: "sptx-seed-0001",
      transactionCode: "SPAY-0001",
      commitmentId: "spc-seed-0001",
      commitmentCode: "SPC-0001",
      invoiceId: "sinv-seed-0001",
      invoiceNumber: "MTE-INV-2026-410",
      supplierId: "SUP-002",
      supplierName: "Motion Tech Equipment",
      projectId: "PRJ-2026-0036",
      projectName: "Herat Cultural Heritage Series",
      transactionType: "Invoice Payment",
      transactionDate: "2026-10-12",
      amount: 6000,
      currency: "USD",
      paymentMethod: "Bank Transfer",
      referenceNumber: "AIB-SUP-4101",
      receiptName: "mte-50pct-receipt.pdf",
      notes: "50% rental installment against MTE-INV-2026-410.",
      recordedBy: "Farid Ahmad",
      createdAt: "2026-10-12",
    },
    {
      id: "sptx-seed-0002",
      transactionCode: "SPAY-0002",
      commitmentId: "spc-seed-0001",
      commitmentCode: "SPC-0001",
      supplierId: "SUP-002",
      supplierName: "Motion Tech Equipment",
      projectId: "PRJ-2026-0036",
      projectName: "Herat Cultural Heritage Series",
      transactionType: "Security Deposit Held",
      transactionDate: "2026-10-11",
      amount: 1500,
      currency: "USD",
      paymentMethod: "Bank Transfer",
      referenceNumber: "DEP-MTE-410",
      receiptName: "mte-deposit-slip.pdf",
      notes: "Refundable security deposit (strictly separate from rental expense).",
      recordedBy: "Farid Ahmad",
      createdAt: "2026-10-11",
    },
  ];

  // Seed Crew Payable Commitments ONLY for allocations belonging to Approved projects
  const approvedProjectIds = new Set(
    projectsSeed
      .filter((p) => (p.approvalStatus ?? (p.status === "Rejected" ? "Rejected" : "Approved")) === "Approved")
      .map((p) => p.id),
  );

  const seedCrewCommitments: CrewPayableCommitment[] = crewStore.allocations
    .filter((a) => a.allocationStatus !== "Cancelled" && approvedProjectIds.has(a.projectId))
    .map((a, idx) =>
      recalculateCrewCommitment(
        {
          id: `cpc-seed-${String(idx + 1).padStart(4, "0")}`,
          commitmentCode: `CPC-${String(idx + 1).padStart(4, "0")}`,
          projectId: a.projectId,
          projectName: a.projectName,
          projectAllocationId: a.id,
          crewAllocationId: a.id,
          allocationCode: a.allocationCode,
          staffId: a.staffId,
          staffCode: a.staffCode,
          staffName: a.staffName,
          staffType: a.staffType,
          staffDesignation: a.staffDesignation,
          responsibility: a.responsibility,
          startDate: a.startDate,
          endDate: a.endDate,
          paymentModel: a.paymentModel,
          currency: a.currency,
          units: a.units,
          agreedRate: a.agreedRate,
          agreedFee: a.estimatedTotalFee,
          requestedTotal: 0,
          approvedPayable: 0,
          advancesRequested: 0,
          advancesPaid: 0,
          invoicesVouchersPaid: 0,
          totalPaid: 0,
          approvedOutstanding: 0,
          uncommittedFeeRemaining: a.estimatedTotalFee,
          commitmentStatus: "Committed",
          paymentStatus: "Unpaid",
          notes: `Payable commitment from approved project ${a.projectId} (${a.allocationCode}).`,
          createdBy: "Ahmad Khan",
          createdAt: a.createdAt || todayIso(),
          updatedAt: a.updatedAt || todayIso(),
        },
        crewStore.payments,
      ),
    );

  return {
    supplierCommitments: seedSupplierCommitments.map((c) =>
      recalculateSupplierCommitment(c, seedSupplierInvoices, seedSupplierTransactions),
    ),
    supplierInvoices: seedSupplierInvoices,
    supplierTransactions: seedSupplierTransactions,
    crewCommitments: seedCrewCommitments,
    auditLogs: [
      {
        id: "fpa-seed-1",
        ledger: "SupplierPayables",
        entityId: "spc-seed-0001",
        entityLabel: "SPC-0001 · Motion Tech Equipment",
        action: "Commitment & Deposit Linked",
        summary: "Approved project PRJ-2026-0036 committed $12,000 rental; $6,000 paid and $1,500 refundable deposit tracked separately.",
        actorName: "Farid Ahmad",
        actorRole: "finance",
        createdAt: "2026-10-12",
      },
      {
        id: "fpa-seed-2",
        ledger: "SupplierPayables",
        entityId: "spc-seed-0002",
        entityLabel: "SPC-0002 · Audio Pro Kabul",
        action: "Commitment Created on Approval",
        summary: "Approved project PRJ-2026-0048 created payable commitment SPC-0002 for AFN 280,000 (Unpaid).",
        actorName: "Ahmad Khan",
        actorRole: "ceo",
        createdAt: "2026-09-28",
      },
    ],
    updatedAt: nowIso(),
  };
}

export function getFinancePayablesMemoryStore(): FinancePayablesWorkspaceState {
  if (!globalForPayables.__cmcsFinancePayablesStore) {
    globalForPayables.__cmcsFinancePayablesStore = buildInitialFinancePayablesState();
  }
  return globalForPayables.__cmcsFinancePayablesStore;
}

function appendPayableAudit(
  store: FinancePayablesWorkspaceState,
  entry: Omit<FinancePayablesAuditEntry, "id" | "createdAt">,
) {
  store.auditLogs.unshift({
    id: `fpa-${randomUUID()}`,
    ...entry,
    createdAt: todayIso(),
  });
}

function mapSupplierCommitmentRow(r: any): SupplierPayableCommitment {
  const committed = Number(r.committed_amount ?? 0);
  const additional = Number(r.additional_charges ?? 0);
  const totalRentalExpense = round2(committed + additional);
  const paid = Number(r.paid_amount ?? 0);
  const depositHeld = Number(r.deposit_held ?? 0);
  const depositRefunded = Number(r.deposit_refunded ?? 0);
  const depositApplied = Number(r.deposit_applied ?? 0);
  return {
    id: r.id,
    commitmentCode: r.commitment_code,
    projectId: r.project_id,
    projectName: r.project_name,
    projectAllocationId: r.project_allocation_id ?? undefined,
    allocationCode: r.allocation_code ?? "",
    supplierId: r.supplier_id,
    supplierName: r.supplier_name,
    catalogItemId: r.catalog_item_id ?? undefined,
    equipmentName: r.equipment_name,
    quantity: Number(r.quantity ?? 1),
    unitType: r.unit_type ?? "Per Day",
    unitRate: Number(r.unit_rate ?? 0),
    startDate: String(r.start_date).slice(0, 10),
    endDate: String(r.end_date).slice(0, 10),
    durationUnits: Number(r.duration_units ?? 1),
    currency: r.currency === "AFN" ? "AFN" : "USD",
    exchangeRate: Number(r.exchange_rate ?? 70),
    committedAmount: committed,
    additionalCharges: additional,
    totalRentalExpense,
    invoicedAmount: Number(r.invoiced_amount ?? 0),
    paidAmount: paid,
    outstandingBalance: round2(Math.max(0, totalRentalExpense - paid)),
    depositHeld,
    depositRefunded,
    depositApplied,
    netDepositHeld: round2(Math.max(0, depositHeld - depositRefunded - depositApplied)),
    commitmentStatus: r.commitment_status,
    paymentStatus: r.payment_status,
    notes: r.notes ?? "",
    createdBy: r.created_by ?? "System",
    createdAt: String(r.created_at ?? "").slice(0, 10),
    updatedAt: String(r.updated_at ?? "").slice(0, 10),
  };
}

function mapSupplierInvoiceRow(r: any, commitmentCode = ""): SupplierInvoiceRecord {
  const amount = Number(r.amount ?? 0);
  const additional = Number(r.additional_charges ?? 0);
  const totalAmount = round2(amount + additional);
  const paidAmount = Number(r.paid_amount ?? 0);
  return {
    id: r.id,
    invoiceCode: r.invoice_code,
    commitmentId: r.commitment_id,
    commitmentCode: r.commitment_code ?? commitmentCode,
    supplierId: r.supplier_id,
    supplierName: r.supplier_name,
    projectId: r.project_id,
    projectName: r.project_name,
    invoiceNumber: r.invoice_number,
    invoiceDate: String(r.invoice_date).slice(0, 10),
    dueDate: r.due_date ? String(r.due_date).slice(0, 10) : "",
    currency: r.currency === "AFN" ? "AFN" : "USD",
    amount,
    additionalCharges: additional,
    totalAmount,
    paidAmount,
    outstandingAmount: round2(Math.max(0, totalAmount - paidAmount)),
    verificationStatus: r.verification_status,
    approvalStatus: r.approval_status,
    paymentStatus: r.payment_status,
    attachmentName: r.attachment_name ?? "",
    attachmentData: r.attachment_data || undefined,
    notes: r.notes ?? "",
    rejectionReason: r.rejection_reason ?? "",
    submittedBy: r.submitted_by ?? "",
    verifiedBy: r.verified_by ?? "",
    approvedBy: r.approved_by ?? "",
    createdAt: String(r.created_at ?? "").slice(0, 10),
    updatedAt: String(r.updated_at ?? "").slice(0, 10),
  };
}

function mapSupplierTxRow(r: any): SupplierPayableTransaction {
  return {
    id: r.id,
    transactionCode: r.transaction_code,
    commitmentId: r.commitment_id,
    commitmentCode: r.commitment_code ?? "",
    invoiceId: r.invoice_id ?? undefined,
    invoiceNumber: r.invoice_number ?? undefined,
    supplierId: r.supplier_id,
    supplierName: r.supplier_name ?? "",
    projectId: r.project_id,
    projectName: r.project_name ?? "",
    transactionType: r.transaction_type,
    transactionDate: String(r.transaction_date).slice(0, 10),
    amount: Number(r.amount ?? 0),
    currency: r.currency === "AFN" ? "AFN" : "USD",
    paymentMethod: r.payment_method ?? "Bank Transfer",
    referenceNumber: r.reference_number ?? "",
    receiptName: r.receipt_name ?? "",
    notes: r.notes ?? "",
    recordedBy: r.recorded_by ?? "",
    createdAt: String(r.created_at ?? "").slice(0, 10),
  };
}

function mapCrewCommitmentRow(r: any): CrewPayableCommitment {
  return {
    id: r.id,
    commitmentCode: r.commitment_code,
    projectId: r.project_id,
    projectName: r.project_name,
    projectAllocationId: r.project_allocation_id ?? undefined,
    crewAllocationId: r.crew_allocation_id ?? undefined,
    allocationCode: r.allocation_code ?? "",
    staffId: r.staff_id,
    staffCode: r.staff_code,
    staffName: r.staff_name,
    staffType: r.staff_type,
    staffDesignation: r.staff_designation ?? "",
    responsibility: r.responsibility ?? "",
    startDate: String(r.start_date).slice(0, 10),
    endDate: String(r.end_date).slice(0, 10),
    paymentModel: r.payment_model ?? "Daily Rate",
    currency: r.currency === "USD" ? "USD" : "AFN",
    units: Number(r.units ?? 1),
    agreedRate: Number(r.agreed_rate ?? 0),
    agreedFee: Number(r.agreed_fee ?? 0),
    requestedTotal: 0,
    approvedPayable: Number(r.approved_payable ?? 0),
    advancesRequested: 0,
    advancesPaid: Number(r.advances_paid ?? 0),
    invoicesVouchersPaid: Number(r.invoices_vouchers_paid ?? 0),
    totalPaid: Number(r.total_paid ?? 0),
    approvedOutstanding: Math.max(0, Number(r.approved_payable ?? 0) - Number(r.total_paid ?? 0)),
    uncommittedFeeRemaining: Number(r.agreed_fee ?? 0),
    commitmentStatus: r.commitment_status,
    paymentStatus: r.payment_status,
    notes: r.notes ?? "",
    createdBy: r.created_by ?? "System",
    createdAt: String(r.created_at ?? "").slice(0, 10),
    updatedAt: String(r.updated_at ?? "").slice(0, 10),
  };
}

async function ensurePayablesPostgresSeeded() {
  if (pgSeedAttempted) return;
  pgSeedAttempted = true;
  const existing = await query<{ count: string }>(
    "SELECT COUNT(*) AS count FROM supplier_payable_commitments",
  );
  if (Number(existing[0]?.count ?? 0) > 0) return;

  const seed = buildInitialFinancePayablesState();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const scIdMap = new Map<string, string>();
    for (const c of seed.supplierCommitments) {
      const id = randomUUID();
      scIdMap.set(c.id, id);
      await client.query(
        `INSERT INTO supplier_payable_commitments (
           id, commitment_code, project_id, project_name, project_allocation_id, allocation_code,
           supplier_id, supplier_name, catalog_item_id, equipment_name, quantity, unit_type, unit_rate,
           start_date, end_date, duration_units, currency, exchange_rate, committed_amount,
           additional_charges, invoiced_amount, paid_amount, deposit_held, deposit_refunded,
           deposit_applied, commitment_status, payment_status, notes, created_by
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29
         ) ON CONFLICT (project_allocation_id) DO NOTHING`,
        [
          id,
          c.commitmentCode,
          c.projectId,
          c.projectName,
          c.projectAllocationId ?? null,
          c.allocationCode,
          c.supplierId,
          c.supplierName,
          c.catalogItemId ?? null,
          c.equipmentName,
          c.quantity,
          c.unitType,
          c.unitRate,
          c.startDate,
          c.endDate,
          c.durationUnits,
          c.currency,
          c.exchangeRate,
          c.committedAmount,
          c.additionalCharges,
          c.invoicedAmount,
          c.paidAmount,
          c.depositHeld,
          c.depositRefunded,
          c.depositApplied,
          c.commitmentStatus,
          c.paymentStatus,
          c.notes,
          c.createdBy,
        ],
      );
    }

    const invIdMap = new Map<string, string>();
    for (const inv of seed.supplierInvoices) {
      const id = randomUUID();
      invIdMap.set(inv.id, id);
      const commId = scIdMap.get(inv.commitmentId);
      if (!commId) continue;
      await client.query(
        `INSERT INTO supplier_invoices (
           id, invoice_code, commitment_id, supplier_id, supplier_name, project_id, project_name,
           invoice_number, invoice_date, due_date, currency, amount, additional_charges, paid_amount,
           verification_status, approval_status, payment_status, attachment_name, notes,
           rejection_reason, submitted_by, verified_by, approved_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
         ON CONFLICT (invoice_code) DO NOTHING`,
        [
          id,
          inv.invoiceCode,
          commId,
          inv.supplierId,
          inv.supplierName,
          inv.projectId,
          inv.projectName,
          inv.invoiceNumber,
          inv.invoiceDate,
          inv.dueDate || null,
          inv.currency,
          inv.amount,
          inv.additionalCharges,
          inv.paidAmount,
          inv.verificationStatus,
          inv.approvalStatus,
          inv.paymentStatus,
          inv.attachmentName,
          inv.notes,
          inv.rejectionReason,
          inv.submittedBy,
          inv.verifiedBy,
          inv.approvedBy,
        ],
      );
    }

    for (const tx of seed.supplierTransactions) {
      const commId = scIdMap.get(tx.commitmentId);
      if (!commId) continue;
      await client.query(
        `INSERT INTO supplier_payable_transactions (
           id, transaction_code, commitment_id, invoice_id, supplier_id, project_id,
           transaction_type, transaction_date, amount, currency, payment_method,
           reference_number, receipt_name, notes, recorded_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         ON CONFLICT (transaction_code) DO NOTHING`,
        [
          randomUUID(),
          tx.transactionCode,
          commId,
          tx.invoiceId ? invIdMap.get(tx.invoiceId) ?? null : null,
          tx.supplierId,
          tx.projectId,
          tx.transactionType,
          tx.transactionDate,
          tx.amount,
          tx.currency,
          tx.paymentMethod,
          tx.referenceNumber,
          tx.receiptName,
          tx.notes,
          tx.recordedBy,
        ],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    if (isConnectionFailure(err)) pgUnavailable = true;
    await client.query("ROLLBACK").catch(() => {});
  } finally {
    client.release();
  }
}

export async function syncSupplierPayablesPg(state: FinancePayablesWorkspaceState) {
  if (!isPostgresConfigured()) return;
  let client: PoolClient | null = null;
  try {
    client = await db.connect();
    await client.query("BEGIN");
    for (const c of state.supplierCommitments) {
      await client.query(
        `INSERT INTO supplier_payable_commitments (
           id, commitment_code, project_id, project_name, project_allocation_id, allocation_code,
           supplier_id, supplier_name, catalog_item_id, equipment_name, quantity, unit_type, unit_rate,
           start_date, end_date, duration_units, currency, exchange_rate, committed_amount,
           additional_charges, invoiced_amount, paid_amount, deposit_held, deposit_refunded,
           deposit_applied, commitment_status, payment_status, notes, created_by
         ) VALUES (
           COALESCE(NULLIF($1,'')::uuid, gen_random_uuid()),
           $2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29
         )
         ON CONFLICT (commitment_code) DO UPDATE SET
           project_name = EXCLUDED.project_name,
           equipment_name = EXCLUDED.equipment_name,
           quantity = EXCLUDED.quantity,
           unit_type = EXCLUDED.unit_type,
           unit_rate = EXCLUDED.unit_rate,
           start_date = EXCLUDED.start_date,
           end_date = EXCLUDED.end_date,
           duration_units = EXCLUDED.duration_units,
           currency = EXCLUDED.currency,
           exchange_rate = EXCLUDED.exchange_rate,
           committed_amount = EXCLUDED.committed_amount,
           additional_charges = EXCLUDED.additional_charges,
           invoiced_amount = EXCLUDED.invoiced_amount,
           paid_amount = EXCLUDED.paid_amount,
           deposit_held = EXCLUDED.deposit_held,
           deposit_refunded = EXCLUDED.deposit_refunded,
           deposit_applied = EXCLUDED.deposit_applied,
           commitment_status = EXCLUDED.commitment_status,
           payment_status = EXCLUDED.payment_status,
           notes = EXCLUDED.notes`,
        [
          /^[0-9a-f-]{36}$/i.test(c.id) ? c.id : "",
          c.commitmentCode,
          c.projectId,
          c.projectName,
          c.projectAllocationId ?? null,
          c.allocationCode,
          c.supplierId,
          c.supplierName,
          c.catalogItemId ?? null,
          c.equipmentName,
          c.quantity,
          c.unitType,
          c.unitRate,
          c.startDate,
          c.endDate,
          c.durationUnits,
          c.currency,
          c.exchangeRate,
          c.committedAmount,
          c.additionalCharges,
          c.invoicedAmount,
          c.paidAmount,
          c.depositHeld,
          c.depositRefunded,
          c.depositApplied,
          c.commitmentStatus,
          c.paymentStatus,
          c.notes,
          c.createdBy,
        ],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    if (isConnectionFailure(err)) pgUnavailable = true;
    if (client) await client.query("ROLLBACK").catch(() => {});
  } finally {
    client?.release();
  }
}

export async function getFinancePayablesWorkspace(): Promise<{
  source: "postgres" | "workspace-store";
  data: FinancePayablesWorkspaceState;
  supplierSummaries: SupplierPayableLedgerSummary[];
  crewFinancialHistory: CrewMemberFinancialHistorySummary[];
}> {
  const crewStore = getCrewMemoryStore();
  const memStore = getFinancePayablesMemoryStore();

  // Always keep crew commitments synced with live crew payment records in memory store
  memStore.crewCommitments = memStore.crewCommitments.map((c) =>
    recalculateCrewCommitment(c, crewStore.payments),
  );
  memStore.supplierCommitments = memStore.supplierCommitments.map((c) =>
    recalculateSupplierCommitment(c, memStore.supplierInvoices, memStore.supplierTransactions),
  );

  if (!isPostgresConfigured()) {
    return {
      source: "workspace-store",
      data: memStore,
      supplierSummaries: summarizeSupplierPayablesBySupplier(memStore.supplierCommitments),
      crewFinancialHistory: buildCrewFinancialHistory(
        crewStore.staff,
        memStore.crewCommitments,
        crewStore.payments,
      ),
    };
  }

  try {
    await ensurePayablesPostgresSeeded();
    const [scRows, invRows, txRows, ccRows] = await Promise.all([
      query("SELECT * FROM supplier_payable_commitments ORDER BY created_at DESC"),
      query(
        `SELECT i.*, c.commitment_code
         FROM supplier_invoices i
         JOIN supplier_payable_commitments c ON c.id = i.commitment_id
         ORDER BY i.created_at DESC`,
      ),
      query(
        `SELECT t.*, c.commitment_code, c.supplier_name, c.project_name, i.invoice_number
         FROM supplier_payable_transactions t
         JOIN supplier_payable_commitments c ON c.id = t.commitment_id
         LEFT JOIN supplier_invoices i ON i.id = t.invoice_id
         ORDER BY t.transaction_date DESC, t.created_at DESC`,
      ),
      query("SELECT * FROM crew_payable_commitments ORDER BY created_at DESC"),
    ]);

    const supplierInvoices = invRows.map((r) => mapSupplierInvoiceRow(r));
    const supplierTransactions = txRows.map(mapSupplierTxRow);
    const supplierCommitments = scRows
      .map(mapSupplierCommitmentRow)
      .map((c) => recalculateSupplierCommitment(c, supplierInvoices, supplierTransactions));

    const crewCommitments =
      ccRows.length > 0
        ? ccRows.map(mapCrewCommitmentRow).map((c) => recalculateCrewCommitment(c, crewStore.payments))
        : memStore.crewCommitments;

    const payload: FinancePayablesWorkspaceState = {
      supplierCommitments,
      supplierInvoices,
      supplierTransactions,
      crewCommitments,
      auditLogs: memStore.auditLogs,
      updatedAt: nowIso(),
    };

    return {
      source: "postgres",
      data: payload,
      supplierSummaries: summarizeSupplierPayablesBySupplier(supplierCommitments),
      crewFinancialHistory: buildCrewFinancialHistory(
        crewStore.staff,
        crewCommitments,
        crewStore.payments,
      ),
    };
  } catch (err) {
    if (isConnectionFailure(err)) pgUnavailable = true;
    return {
      source: "workspace-store",
      data: memStore,
      supplierSummaries: summarizeSupplierPayablesBySupplier(memStore.supplierCommitments),
      crewFinancialHistory: buildCrewFinancialHistory(
        crewStore.staff,
        memStore.crewCommitments,
        crewStore.payments,
      ),
    };
  }
}

/**
 * Synchronizes Supplier & Crew Payable Commitments when a project is Approved or an
 * already-Approved project is edited.
 * - Draft, Under Review, Changes Requested, and Rejected projects NEVER create commitments.
 * - Approved allocations create payable commitments WITHOUT recording payments or expenses.
 * - Idempotent by projectAllocationId so edits/resubmissions never create duplicate commitments.
 */
export async function syncPayableCommitmentsForProject(params: {
  project: Project;
  allocations: ProjectResourceAllocation[];
  actor: { name: string; role: string };
}): Promise<{ supplierCommitmentsCreated: number; crewCommitmentsCreated: number }> {
  return withPayablesLock(async () => {
    const { project, allocations, actor } = params;
    const store = getFinancePayablesMemoryStore();
    const crewStore = getCrewMemoryStore();
    const equipStore = getEquipmentMemoryStore();
    const today = todayIso();

    // Critical invariant: Draft and unapproved projects MUST NOT create payable commitments.
    if (project.approvalStatus !== "Approved") {
      // If a previously unapproved project shouldn't have commitments, cancel any uncommitted leftovers
      store.supplierCommitments = store.supplierCommitments.map((c) =>
        c.projectId === project.id &&
        c.paidAmount <= 0 &&
        c.invoicedAmount <= 0 &&
        c.netDepositHeld <= 0 &&
        c.commitmentStatus !== "Cancelled"
          ? { ...c, commitmentStatus: "Cancelled", updatedAt: today }
          : c,
      );
      store.crewCommitments = store.crewCommitments.map((c) =>
        c.projectId === project.id &&
        c.requestedTotal <= 0 &&
        c.totalPaid <= 0 &&
        c.commitmentStatus !== "Cancelled"
          ? { ...c, commitmentStatus: "Cancelled", updatedAt: today }
          : c,
      );
      store.updatedAt = nowIso();
      return { supplierCommitmentsCreated: 0, crewCommitmentsCreated: 0 };
    }

    const activeAllocs = allocations.filter(
      (a) => a.bookingStatus !== "Released" && a.bookingStatus !== "Cancelled",
    );

    const activeSupplierAllocIds = new Set(
      activeAllocs
        .filter((a) => a.resourceType === "Equipment" && a.resourceSource === "SupplierCatalog")
        .map((a) => a.id),
    );
    const activeCrewAllocIds = new Set(
      activeAllocs
        .filter((a) => a.resourceType === "Staff" && a.resourceSource === "CrewStaff")
        .map((a) => a.id),
    );

    // Guard removals on already-approved projects if financial records/payments exist
    for (const oldSup of store.supplierCommitments) {
      if (
        oldSup.projectId === project.id &&
        oldSup.commitmentStatus !== "Cancelled" &&
        oldSup.projectAllocationId &&
        !activeSupplierAllocIds.has(oldSup.projectAllocationId)
      ) {
        if (oldSup.paidAmount > 0 || oldSup.invoicedAmount > 0 || oldSup.netDepositHeld > 0) {
          throw new FinancePayablesError(
            409,
            "ALLOCATION_HAS_SUPPLIER_PAYABLES",
            `Cannot remove supplier equipment "${oldSup.equipmentName}" because invoices, payments, or deposits are already recorded against ${oldSup.commitmentCode}.`,
          );
        }
        oldSup.commitmentStatus = "Cancelled";
        oldSup.updatedAt = today;
      }
    }

    for (const oldCrew of store.crewCommitments) {
      if (
        oldCrew.projectId === project.id &&
        oldCrew.commitmentStatus !== "Cancelled" &&
        oldCrew.projectAllocationId &&
        !activeCrewAllocIds.has(oldCrew.projectAllocationId)
      ) {
        const recalc = recalculateCrewCommitment(oldCrew, crewStore.payments);
        if (recalc.requestedTotal > 0 || recalc.totalPaid > 0) {
          throw new FinancePayablesError(
            409,
            "ALLOCATION_HAS_CREW_PAYABLES",
            `Cannot remove ${oldCrew.staffName} from ${project.id} because invoices, vouchers, advances, or payments exist against ${oldCrew.commitmentCode}.`,
          );
        }
        oldCrew.commitmentStatus = "Cancelled";
        oldCrew.updatedAt = today;
      }
    }

    let supplierCommitmentsCreated = 0;
    let crewCommitmentsCreated = 0;

    // 1. Upsert Supplier Payable Commitments idempotently (by projectAllocationId)
    for (const alloc of activeAllocs) {
      if (alloc.resourceType !== "Equipment" || alloc.resourceSource !== "SupplierCatalog") {
        continue;
      }
      const catalogItem = equipStore.supplierCatalog.find((c) => c.id === alloc.resourceId);
      const supplierId = alloc.supplierId || catalogItem?.supplierId || "";
      const supplier = equipStore.suppliers.find((s) => s.id === supplierId);
      const supplierName = alloc.supplierName || supplier?.name || "External Supplier";
      if (!supplierId) continue;

      const currency: PayableCurrency = alloc.originalCurrency === "AFN" ? "AFN" : "USD";
      const totals = computeAllocationLineTotals(alloc, currency, project.exchangeRate ?? 70);
      const committedAmount = round2(totals.lineCostOriginal);
      const startDate = alloc.startDateTime.slice(0, 10) || project.start;
      const endDate = alloc.endDateTime.slice(0, 10) || startDate;

      const existingIdx = store.supplierCommitments.findIndex(
        (c) => c.projectAllocationId === alloc.id,
      );

      if (existingIdx >= 0) {
        const current = recalculateSupplierCommitment(
          store.supplierCommitments[existingIdx],
          store.supplierInvoices,
          store.supplierTransactions,
        );
        if (committedAmount + current.additionalCharges < current.paidAmount - 0.005) {
          throw new FinancePayablesError(
            409,
            "COMMITMENT_BELOW_PAID",
            `Cannot reduce ${current.commitmentCode} (${current.equipmentName}) below already paid ${current.currency} ${current.paidAmount}.`,
          );
        }
        const updatedBase: SupplierPayableCommitment = {
          ...current,
          projectName: project.name,
          allocationCode: alloc.allocationCode,
          supplierId,
          supplierName,
          catalogItemId: alloc.resourceId,
          equipmentName: alloc.resourceLabel,
          quantity: Math.max(0.5, Number(alloc.quantity) || 1),
          unitType: alloc.unitType,
          unitRate: round2(alloc.costRate),
          startDate,
          endDate,
          durationUnits: totals.multiplier,
          currency,
          exchangeRate: alloc.exchangeRate || project.exchangeRate || 70,
          committedAmount,
          commitmentStatus:
            current.commitmentStatus === "Cancelled" ? "Committed" : current.commitmentStatus,
          updatedAt: today,
        };
        store.supplierCommitments[existingIdx] = recalculateSupplierCommitment(
          updatedBase,
          store.supplierInvoices,
          store.supplierTransactions,
        );
      } else {
        const code = derivePayableSequentialCode(
          store.supplierCommitments.map((c) => c.commitmentCode),
          "SPC-",
        );
        const created = recalculateSupplierCommitment(
          {
            id: `spc-${randomUUID()}`,
            commitmentCode: code,
            projectId: project.id,
            projectName: project.name,
            projectAllocationId: alloc.id,
            allocationCode: alloc.allocationCode,
            supplierId,
            supplierName,
            catalogItemId: alloc.resourceId,
            equipmentName: alloc.resourceLabel,
            quantity: Math.max(0.5, Number(alloc.quantity) || 1),
            unitType: alloc.unitType,
            unitRate: round2(alloc.costRate),
            startDate,
            endDate,
            durationUnits: totals.multiplier,
            currency,
            exchangeRate: alloc.exchangeRate || project.exchangeRate || 70,
            committedAmount,
            additionalCharges: 0,
            totalRentalExpense: committedAmount,
            invoicedAmount: 0,
            paidAmount: 0,
            outstandingBalance: committedAmount,
            depositHeld: 0,
            depositRefunded: 0,
            depositApplied: 0,
            netDepositHeld: 0,
            commitmentStatus: "Committed",
            paymentStatus: "Unpaid",
            notes: `Auto-committed on approval of ${project.id} (${alloc.allocationCode}).`,
            createdBy: actor.name,
            createdAt: today,
            updatedAt: today,
          },
          store.supplierInvoices,
          store.supplierTransactions,
        );
        store.supplierCommitments.unshift(created);
        supplierCommitmentsCreated += 1;
        appendPayableAudit(store, {
          ledger: "SupplierPayables",
          entityId: created.id,
          entityLabel: `${created.commitmentCode} · ${created.supplierName}`,
          action: "Payable Commitment Created",
          summary: `Project ${project.id} approved: committed ${created.currency} ${created.committedAmount} for ${created.equipmentName} (${alloc.allocationCode}). No payment recorded.`,
          actorName: actor.name,
          actorRole: actor.role,
        });
      }
    }

    // 2. Upsert Crew Payable Commitments idempotently (by projectAllocationId)
    for (const alloc of activeAllocs) {
      if (alloc.resourceType !== "Staff" || alloc.resourceSource !== "CrewStaff") {
        continue;
      }
      const staffMember = crewStore.staff.find((s) => s.id === alloc.resourceId);
      if (!staffMember) continue;

      const currency: PayableCurrency = alloc.originalCurrency === "USD" ? "USD" : "AFN";
      const totals = computeAllocationLineTotals(alloc, currency, project.exchangeRate ?? 70);
      const agreedFee = round2(totals.lineCostOriginal);
      const startDate = alloc.startDateTime.slice(0, 10) || project.start;
      const endDate = alloc.endDateTime.slice(0, 10) || startDate;
      const paymentModel =
        alloc.unitType === "Per Hour"
          ? "Hourly Rate"
          : alloc.unitType === "Per Day"
            ? "Daily Rate"
            : "Fixed Project Fee";

      const existingIdx = store.crewCommitments.findIndex(
        (c) =>
          c.projectAllocationId === alloc.id ||
          (alloc.linkedCrewAllocationId && c.crewAllocationId === alloc.linkedCrewAllocationId),
      );

      if (existingIdx >= 0) {
        const current = recalculateCrewCommitment(
          store.crewCommitments[existingIdx],
          crewStore.payments,
        );
        if (agreedFee < current.requestedTotal - 0.005) {
          throw new FinancePayablesError(
            409,
            "FEE_BELOW_BILLED",
            `Cannot lower ${current.staffName}'s agreed fee below already submitted/approved payables (${current.currency} ${current.requestedTotal}).`,
          );
        }
        const updatedBase: CrewPayableCommitment = {
          ...current,
          projectName: project.name,
          projectAllocationId: alloc.id,
          crewAllocationId: alloc.linkedCrewAllocationId ?? current.crewAllocationId,
          allocationCode: alloc.allocationCode,
          staffCode: staffMember.staffCode,
          staffName: staffMember.fullName,
          staffType: staffMember.staffType,
          staffDesignation: staffMember.designation,
          responsibility: alloc.assignedFunction || staffMember.designation,
          startDate,
          endDate,
          paymentModel,
          currency,
          units: totals.multiplier,
          agreedRate: round2(alloc.costRate),
          agreedFee,
          commitmentStatus:
            current.commitmentStatus === "Cancelled" ? "Committed" : current.commitmentStatus,
          updatedAt: today,
        };
        store.crewCommitments[existingIdx] = recalculateCrewCommitment(
          updatedBase,
          crewStore.payments,
        );
      } else {
        const code = derivePayableSequentialCode(
          store.crewCommitments.map((c) => c.commitmentCode),
          "CPC-",
        );
        const created = recalculateCrewCommitment(
          {
            id: `cpc-${randomUUID()}`,
            commitmentCode: code,
            projectId: project.id,
            projectName: project.name,
            projectAllocationId: alloc.id,
            crewAllocationId: alloc.linkedCrewAllocationId,
            allocationCode: alloc.allocationCode,
            staffId: staffMember.id,
            staffCode: staffMember.staffCode,
            staffName: staffMember.fullName,
            staffType: staffMember.staffType,
            staffDesignation: staffMember.designation,
            responsibility: alloc.assignedFunction || staffMember.designation,
            startDate,
            endDate,
            paymentModel,
            currency,
            units: totals.multiplier,
            agreedRate: round2(alloc.costRate),
            agreedFee,
            requestedTotal: 0,
            approvedPayable: 0,
            advancesRequested: 0,
            advancesPaid: 0,
            invoicesVouchersPaid: 0,
            totalPaid: 0,
            approvedOutstanding: 0,
            uncommittedFeeRemaining: agreedFee,
            commitmentStatus: "Committed",
            paymentStatus: "Unpaid",
            notes: `Auto-committed on approval of ${project.id} (${alloc.allocationCode}).`,
            createdBy: actor.name,
            createdAt: today,
            updatedAt: today,
          },
          crewStore.payments,
        );
        store.crewCommitments.unshift(created);
        crewCommitmentsCreated += 1;
        appendPayableAudit(store, {
          ledger: "CrewPayables",
          entityId: created.id,
          entityLabel: `${created.commitmentCode} · ${created.staffName}`,
          action: "Crew Payable Commitment Created",
          summary: `Project ${project.id} approved: committed ${created.currency} ${created.agreedFee} for ${created.staffName} (${created.responsibility}). No payment recorded.`,
          actorName: actor.name,
          actorRole: actor.role,
        });
      }
    }

    store.updatedAt = nowIso();
    if (isPostgresConfigured()) {
      await syncSupplierPayablesPg(store);
    }

    return { supplierCommitmentsCreated, crewCommitmentsCreated };
  });
}

export function refreshCrewCommitmentsFromMemory() {
  const store = getFinancePayablesMemoryStore();
  const crewStore = getCrewMemoryStore();
  store.crewCommitments = store.crewCommitments.map((c) =>
    recalculateCrewCommitment(c, crewStore.payments),
  );
  store.updatedAt = nowIso();
}

export async function recordSupplierInvoice(
  input: {
    commitmentId: string;
    invoiceNumber: string;
    invoiceDate: string;
    dueDate?: string;
    amount: number;
    additionalCharges?: number;
    attachmentName?: string;
    attachmentData?: string;
    notes?: string;
  },
  actor: { name: string; role: string },
): Promise<SupplierInvoiceRecord> {
  return withPayablesLock(async () => {
    const store = getFinancePayablesMemoryStore();
    const commitment = store.supplierCommitments.find((c) => c.id === input.commitmentId);
    if (!commitment) {
      throw new FinancePayablesError(404, "COMMITMENT_NOT_FOUND", "Supplier payable commitment not found.");
    }
    if (commitment.commitmentStatus === "Cancelled") {
      throw new FinancePayablesError(409, "COMMITMENT_CANCELLED", "Cannot invoice a cancelled commitment.");
    }

    const cleanInv = input.invoiceNumber.trim();
    if (!cleanInv) {
      throw new FinancePayablesError(400, "INVOICE_NUMBER_REQUIRED", "Supplier invoice number is required.");
    }

    const dup = store.supplierInvoices.find(
      (i) =>
        i.supplierId === commitment.supplierId &&
        i.invoiceNumber.trim().toLowerCase() === cleanInv.toLowerCase() &&
        i.verificationStatus !== "Rejected" &&
        i.approvalStatus !== "Rejected",
    );
    if (dup) {
      throw new FinancePayablesError(
        409,
        "DUPLICATE_INVOICE",
        `Duplicate supplier invoice #${cleanInv} already exists (${dup.invoiceCode}) for ${commitment.supplierName}.`,
      );
    }

    const amount = round2(Number(input.amount));
    const additionalCharges = round2(Math.max(0, Number(input.additionalCharges) || 0));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new FinancePayablesError(400, "INVALID_AMOUNT", "Invoice base amount must be greater than zero.");
    }

    const existingInvoicedBase = round2(
      store.supplierInvoices
        .filter(
          (i) =>
            i.commitmentId === commitment.id &&
            i.verificationStatus !== "Rejected" &&
            i.approvalStatus !== "Rejected",
        )
        .reduce((s, i) => s + i.amount, 0),
    );
    const remainingBase = round2(Math.max(0, commitment.committedAmount - existingInvoicedBase));
    if (amount > remainingBase + 0.005) {
      throw new FinancePayablesError(
        409,
        "OVERINVOICING_PREVENTED",
        `Invoice base amount (${commitment.currency} ${amount}) exceeds remaining uncommitted/uninvoiced rental commitment (${commitment.currency} ${remainingBase}). Use Additional Charges for approved extras.`,
      );
    }

    const today = todayIso();
    const invoiceCode = derivePayableSequentialCode(
      store.supplierInvoices.map((i) => i.invoiceCode),
      "SINV-",
    );
    const totalAmount = round2(amount + additionalCharges);
    const created: SupplierInvoiceRecord = {
      id: `sinv-${randomUUID()}`,
      invoiceCode,
      commitmentId: commitment.id,
      commitmentCode: commitment.commitmentCode,
      supplierId: commitment.supplierId,
      supplierName: commitment.supplierName,
      projectId: commitment.projectId,
      projectName: commitment.projectName,
      invoiceNumber: cleanInv,
      invoiceDate: input.invoiceDate,
      dueDate: input.dueDate?.trim() ?? "",
      currency: commitment.currency,
      amount,
      additionalCharges,
      totalAmount,
      paidAmount: 0,
      outstandingAmount: totalAmount,
      verificationStatus: "Pending Verification",
      approvalStatus: "Pending Approval",
      paymentStatus: "Unpaid",
      attachmentName: input.attachmentName?.trim() ?? "",
      attachmentData: input.attachmentData,
      notes: input.notes?.trim() ?? "",
      rejectionReason: "",
      submittedBy: actor.name,
      verifiedBy: "",
      approvedBy: "",
      createdAt: today,
      updatedAt: today,
    };

    store.supplierInvoices.unshift(created);
    store.supplierCommitments = store.supplierCommitments.map((c) =>
      c.id === commitment.id
        ? recalculateSupplierCommitment(c, store.supplierInvoices, store.supplierTransactions)
        : c,
    );
    appendPayableAudit(store, {
      ledger: "SupplierPayables",
      entityId: created.id,
      entityLabel: `${created.invoiceCode} · ${created.supplierName}`,
      action: "Supplier Invoice Recorded",
      summary: `Recorded supplier invoice #${cleanInv} (${created.currency} ${totalAmount}) against ${commitment.commitmentCode} (${commitment.projectId}).`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    store.updatedAt = nowIso();

    if (isPostgresConfigured()) {
      await syncSupplierPayablesPg(store);
    }
    return created;
  });
}

export async function processSupplierPayableAction(
  commitmentId: string,
  payload:
    | { action: "verify_invoice"; invoiceId: string; notes?: string }
    | { action: "approve_invoice"; invoiceId: string; notes?: string }
    | { action: "reject_invoice"; invoiceId: string; reason: string }
    | {
        action: "record_payment";
        invoiceId?: string;
        transactionDate: string;
        amount: number;
        paymentMethod: string;
        referenceNumber?: string;
        receiptName?: string;
        notes?: string;
      }
    | {
        action: "hold_deposit";
        transactionDate: string;
        amount: number;
        paymentMethod: string;
        referenceNumber?: string;
        receiptName?: string;
        notes?: string;
      }
    | {
        action: "refund_deposit";
        transactionDate: string;
        amount: number;
        paymentMethod: string;
        referenceNumber?: string;
        receiptName?: string;
        notes?: string;
      }
    | {
        action: "apply_deposit";
        transactionDate: string;
        amount: number;
        notes?: string;
      },
  actor: { name: string; role: string },
): Promise<{
  commitment: SupplierPayableCommitment;
  invoice?: SupplierInvoiceRecord;
  transaction?: SupplierPayableTransaction;
}> {
  return withPayablesLock(async () => {
    const store = getFinancePayablesMemoryStore();
    const commitmentIdx = store.supplierCommitments.findIndex((c) => c.id === commitmentId);
    if (commitmentIdx < 0) {
      throw new FinancePayablesError(404, "COMMITMENT_NOT_FOUND", "Supplier payable commitment not found.");
    }
    const commitment = recalculateSupplierCommitment(
      store.supplierCommitments[commitmentIdx],
      store.supplierInvoices,
      store.supplierTransactions,
    );
    if (commitment.commitmentStatus === "Cancelled") {
      throw new FinancePayablesError(409, "COMMITMENT_CANCELLED", "Cannot modify a cancelled commitment.");
    }

    const today = todayIso();

    if (
      payload.action === "verify_invoice" ||
      payload.action === "approve_invoice" ||
      payload.action === "reject_invoice"
    ) {
      const invIdx = store.supplierInvoices.findIndex(
        (i) => i.id === payload.invoiceId && i.commitmentId === commitmentId,
      );
      if (invIdx < 0) {
        throw new FinancePayablesError(404, "INVOICE_NOT_FOUND", "Supplier invoice not found.");
      }
      const inv = store.supplierInvoices[invIdx];

      if (payload.action === "verify_invoice") {
        if (inv.verificationStatus !== "Pending Verification") {
          throw new FinancePayablesError(409, "INVALID_STATE", "Only pending invoices can be verified.");
        }
        store.supplierInvoices[invIdx] = {
          ...inv,
          verificationStatus: "Verified",
          verifiedBy: actor.name,
          notes: payload.notes ? `${inv.notes ? `${inv.notes} | ` : ""}${payload.notes}` : inv.notes,
          updatedAt: today,
        };
        appendPayableAudit(store, {
          ledger: "SupplierPayables",
          entityId: inv.id,
          entityLabel: `${inv.invoiceCode} · #${inv.invoiceNumber}`,
          action: "Supplier Invoice Verified",
          summary: `Verified supplier invoice ${inv.invoiceCode} (${inv.currency} ${inv.totalAmount}).`,
          actorName: actor.name,
          actorRole: actor.role,
        });
      } else if (payload.action === "approve_invoice") {
        if (inv.verificationStatus !== "Verified") {
          throw new FinancePayablesError(409, "MUST_VERIFY_FIRST", "Invoice must be Verified before approval.");
        }
        if (inv.approvalStatus !== "Pending Approval") {
          throw new FinancePayablesError(409, "ALREADY_DECIDED", "Invoice approval is already finalized.");
        }
        store.supplierInvoices[invIdx] = {
          ...inv,
          approvalStatus: "Approved",
          approvedBy: actor.name,
          notes: payload.notes ? `${inv.notes ? `${inv.notes} | ` : ""}${payload.notes}` : inv.notes,
          updatedAt: today,
        };
        appendPayableAudit(store, {
          ledger: "SupplierPayables",
          entityId: inv.id,
          entityLabel: `${inv.invoiceCode} · #${inv.invoiceNumber}`,
          action: "Supplier Invoice Approved",
          summary: `Approved supplier invoice ${inv.invoiceCode} for ${inv.currency} ${inv.totalAmount}.`,
          actorName: actor.name,
          actorRole: actor.role,
        });
      } else {
        if (inv.paidAmount > 0) {
          throw new FinancePayablesError(409, "CANNOT_REJECT_PAID", "Cannot reject an invoice with recorded payments.");
        }
        store.supplierInvoices[invIdx] = {
          ...inv,
          verificationStatus: inv.verificationStatus === "Pending Verification" ? "Rejected" : inv.verificationStatus,
          approvalStatus: "Rejected",
          rejectionReason: payload.reason.trim(),
          updatedAt: today,
        };
        appendPayableAudit(store, {
          ledger: "SupplierPayables",
          entityId: inv.id,
          entityLabel: `${inv.invoiceCode} · #${inv.invoiceNumber}`,
          action: "Supplier Invoice Rejected",
          summary: `Rejected supplier invoice ${inv.invoiceCode}: ${payload.reason.trim()}`,
          actorName: actor.name,
          actorRole: actor.role,
        });
      }

      const updatedCommitment = recalculateSupplierCommitment(
        commitment,
        store.supplierInvoices,
        store.supplierTransactions,
      );
      store.supplierCommitments[commitmentIdx] = updatedCommitment;
      store.updatedAt = nowIso();
      return { commitment: updatedCommitment, invoice: store.supplierInvoices[invIdx] };
    }

    const amount = round2(Number(payload.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new FinancePayablesError(400, "INVALID_AMOUNT", "Transaction amount must be greater than zero.");
    }

    if (payload.action === "record_payment") {
      if (amount > commitment.outstandingBalance + 0.005) {
        throw new FinancePayablesError(
          409,
          "OVERPAYMENT_PREVENTED",
          `Payment (${commitment.currency} ${amount}) exceeds remaining rental payable (${commitment.currency} ${commitment.outstandingBalance}).`,
        );
      }
      let linkedInvoice: SupplierInvoiceRecord | undefined;
      if (payload.invoiceId) {
        linkedInvoice = store.supplierInvoices.find(
          (i) => i.id === payload.invoiceId && i.commitmentId === commitmentId,
        );
        if (!linkedInvoice) {
          throw new FinancePayablesError(404, "INVOICE_NOT_FOUND", "Selected supplier invoice was not found.");
        }
        if (linkedInvoice.approvalStatus !== "Approved") {
          throw new FinancePayablesError(409, "INVOICE_NOT_APPROVED", "Invoice must be Verified and Approved before payment.");
        }
        if (amount > linkedInvoice.outstandingAmount + 0.005) {
          throw new FinancePayablesError(
            409,
            "OVERPAYMENT_PREVENTED",
            `Payment exceeds remaining balance on ${linkedInvoice.invoiceCode} (${linkedInvoice.currency} ${linkedInvoice.outstandingAmount}).`,
          );
        }
      }

      const txCode = derivePayableSequentialCode(
        store.supplierTransactions.map((t) => t.transactionCode),
        "SPAY-",
      );
      const tx: SupplierPayableTransaction = {
        id: `sptx-${randomUUID()}`,
        transactionCode: txCode,
        commitmentId: commitment.id,
        commitmentCode: commitment.commitmentCode,
        invoiceId: linkedInvoice?.id,
        invoiceNumber: linkedInvoice?.invoiceNumber,
        supplierId: commitment.supplierId,
        supplierName: commitment.supplierName,
        projectId: commitment.projectId,
        projectName: commitment.projectName,
        transactionType: linkedInvoice ? "Invoice Payment" : "Rental Payment",
        transactionDate: payload.transactionDate,
        amount,
        currency: commitment.currency,
        paymentMethod: payload.paymentMethod.trim() || "Bank Transfer",
        referenceNumber: payload.referenceNumber?.trim() ?? "",
        receiptName: payload.receiptName?.trim() ?? "",
        notes: payload.notes?.trim() ?? "",
        recordedBy: actor.name,
        createdAt: today,
      };
      store.supplierTransactions.unshift(tx);

      if (linkedInvoice) {
        const nextInvPaid = round2(linkedInvoice.paidAmount + amount);
        const nextInvOutstanding = round2(Math.max(0, linkedInvoice.totalAmount - nextInvPaid));
        const nextInvStatus =
          nextInvPaid >= linkedInvoice.totalAmount - 0.005
            ? "Paid"
            : nextInvPaid > 0
              ? "Partially Paid"
              : "Unpaid";
        store.supplierInvoices = store.supplierInvoices.map((i) =>
          i.id === linkedInvoice!.id
            ? {
                ...i,
                paidAmount: nextInvPaid,
                outstandingAmount: nextInvOutstanding,
                paymentStatus: nextInvStatus,
                updatedAt: today,
              }
            : i,
        );
      }

      const updatedCommitment = recalculateSupplierCommitment(
        commitment,
        store.supplierInvoices,
        store.supplierTransactions,
      );
      store.supplierCommitments[commitmentIdx] = updatedCommitment;
      appendPayableAudit(store, {
        ledger: "SupplierPayables",
        entityId: commitment.id,
        entityLabel: `${commitment.commitmentCode} · ${commitment.supplierName}`,
        action: updatedCommitment.paymentStatus === "Paid" ? "Rental Fully Settled" : "Partial Rental Payment",
        summary: `Recorded ${txCode} (${commitment.currency} ${amount}) against ${commitment.commitmentCode}. Remaining balance: ${commitment.currency} ${updatedCommitment.outstandingBalance}.`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      store.updatedAt = nowIso();
      if (isPostgresConfigured()) await syncSupplierPayablesPg(store);
      return { commitment: updatedCommitment, transaction: tx };
    }

    if (payload.action === "hold_deposit") {
      const txCode = derivePayableSequentialCode(
        store.supplierTransactions.map((t) => t.transactionCode),
        "SPAY-",
      );
      const tx: SupplierPayableTransaction = {
        id: `sptx-${randomUUID()}`,
        transactionCode: txCode,
        commitmentId: commitment.id,
        commitmentCode: commitment.commitmentCode,
        supplierId: commitment.supplierId,
        supplierName: commitment.supplierName,
        projectId: commitment.projectId,
        projectName: commitment.projectName,
        transactionType: "Security Deposit Held",
        transactionDate: payload.transactionDate,
        amount,
        currency: commitment.currency,
        paymentMethod: payload.paymentMethod.trim() || "Bank Transfer",
        referenceNumber: payload.referenceNumber?.trim() ?? "",
        receiptName: payload.receiptName?.trim() ?? "",
        notes: payload.notes?.trim() || "Refundable security deposit (separate from rental expense)",
        recordedBy: actor.name,
        createdAt: today,
      };
      store.supplierTransactions.unshift(tx);
      const updatedCommitment = recalculateSupplierCommitment(
        commitment,
        store.supplierInvoices,
        store.supplierTransactions,
      );
      store.supplierCommitments[commitmentIdx] = updatedCommitment;
      appendPayableAudit(store, {
        ledger: "SupplierPayables",
        entityId: commitment.id,
        entityLabel: `${commitment.commitmentCode} · Deposit`,
        action: "Refundable Deposit Held",
        summary: `Recorded refundable security deposit ${txCode} (${commitment.currency} ${amount}) separately from rental expenses.`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      store.updatedAt = nowIso();
      if (isPostgresConfigured()) await syncSupplierPayablesPg(store);
      return { commitment: updatedCommitment, transaction: tx };
    }

    if (payload.action === "refund_deposit") {
      if (amount > commitment.netDepositHeld + 0.005) {
        throw new FinancePayablesError(
          409,
          "REFUND_EXCEEDS_HELD_DEPOSIT",
          `Refund (${commitment.currency} ${amount}) exceeds currently held security deposit (${commitment.currency} ${commitment.netDepositHeld}).`,
        );
      }
      const txCode = derivePayableSequentialCode(
        store.supplierTransactions.map((t) => t.transactionCode),
        "SPAY-",
      );
      const tx: SupplierPayableTransaction = {
        id: `sptx-${randomUUID()}`,
        transactionCode: txCode,
        commitmentId: commitment.id,
        commitmentCode: commitment.commitmentCode,
        supplierId: commitment.supplierId,
        supplierName: commitment.supplierName,
        projectId: commitment.projectId,
        projectName: commitment.projectName,
        transactionType: "Security Deposit Refunded",
        transactionDate: payload.transactionDate,
        amount,
        currency: commitment.currency,
        paymentMethod: payload.paymentMethod.trim() || "Bank Transfer",
        referenceNumber: payload.referenceNumber?.trim() ?? "",
        receiptName: payload.receiptName?.trim() ?? "",
        notes: payload.notes?.trim() || "Refunded refundable security deposit to CMCS",
        recordedBy: actor.name,
        createdAt: today,
      };
      store.supplierTransactions.unshift(tx);
      const updatedCommitment = recalculateSupplierCommitment(
        commitment,
        store.supplierInvoices,
        store.supplierTransactions,
      );
      store.supplierCommitments[commitmentIdx] = updatedCommitment;
      appendPayableAudit(store, {
        ledger: "SupplierPayables",
        entityId: commitment.id,
        entityLabel: `${commitment.commitmentCode} · Deposit`,
        action: "Security Deposit Refunded",
        summary: `Recorded security deposit refund ${txCode} (${commitment.currency} ${amount}). Net deposit held: ${commitment.currency} ${updatedCommitment.netDepositHeld}.`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      store.updatedAt = nowIso();
      if (isPostgresConfigured()) await syncSupplierPayablesPg(store);
      return { commitment: updatedCommitment, transaction: tx };
    }

    // apply_deposit
    if (amount > commitment.netDepositHeld + 0.005) {
      throw new FinancePayablesError(
        409,
        "DEPOSIT_INSUFFICIENT",
        `Amount (${commitment.currency} ${amount}) exceeds held deposit (${commitment.currency} ${commitment.netDepositHeld}).`,
      );
    }
    if (amount > commitment.outstandingBalance + 0.005) {
      throw new FinancePayablesError(
        409,
        "OVERPAYMENT_PREVENTED",
        `Amount (${commitment.currency} ${amount}) exceeds remaining rental payable (${commitment.currency} ${commitment.outstandingBalance}).`,
      );
    }
    const txCode = derivePayableSequentialCode(
      store.supplierTransactions.map((t) => t.transactionCode),
      "SPAY-",
    );
    const tx: SupplierPayableTransaction = {
      id: `sptx-${randomUUID()}`,
      transactionCode: txCode,
      commitmentId: commitment.id,
      commitmentCode: commitment.commitmentCode,
      supplierId: commitment.supplierId,
      supplierName: commitment.supplierName,
      projectId: commitment.projectId,
      projectName: commitment.projectName,
      transactionType: "Deposit Applied",
      transactionDate: payload.transactionDate,
      amount,
      currency: commitment.currency,
      paymentMethod: "Deposit Offset",
      referenceNumber: "",
      receiptName: "",
      notes: payload.notes?.trim() || "Applied held refundable security deposit toward rental payable balance.",
      recordedBy: actor.name,
      createdAt: today,
    };
    store.supplierTransactions.unshift(tx);
    const updatedCommitment = recalculateSupplierCommitment(
      commitment,
      store.supplierInvoices,
      store.supplierTransactions,
    );
    store.supplierCommitments[commitmentIdx] = updatedCommitment;
    appendPayableAudit(store, {
      ledger: "SupplierPayables",
      entityId: commitment.id,
      entityLabel: `${commitment.commitmentCode} · Deposit Applied`,
      action: "Deposit Applied to Payable",
      summary: `Applied ${commitment.currency} ${amount} from held security deposit to ${commitment.commitmentCode}.`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    store.updatedAt = nowIso();
    if (isPostgresConfigured()) await syncSupplierPayablesPg(store);
    return { commitment: updatedCommitment, transaction: tx };
  });
}
