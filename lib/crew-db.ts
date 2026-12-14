import { randomUUID } from "crypto";
import type { PoolClient } from "pg";
import { db, isDatabaseConfigured, query } from "./db";
import { buildInitialCrewWorkspaceState } from "./crew-seed";
import {
  calculateAllocationFee,
  checkCrewAllocationConflicts,
  computeRemainingBillableForAllocation,
  computeSettlementStatus,
  deriveNextSequentialCode,
  isAllocationEligibleForFinance,
} from "./crew-logic";
import { recalculateCrewCommitment } from "./finance-payables-logic";
import type { FinancePayablesWorkspaceState } from "./finance-payables-types";
import type { ProjectsWorkspaceState } from "./project-types";
import {
  CrewAllocationStatus,
  CrewAuditEntry,
  CrewAvailability,
  CrewCurrency,
  CrewMilestoneItem,
  CrewPaymentModel,
  CrewPaymentRecord,
  CrewPaymentRecordType,
  CrewPaymentTransaction,
  CrewPortfolioDocument,
  CrewRecordStatus,
  CrewStaffMember,
  CrewStaffType,
  CrewWorkspacePayload,
  ProjectCrewAllocation,
} from "./crew-types";

export class CrewDomainError extends Error {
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

const globalForCrew = globalThis as typeof globalThis & {
  __cmcsCrewStore?: CrewWorkspacePayload;
  __cmcsFinancePayablesStore?: FinancePayablesWorkspaceState;
  __cmcsProjectsStore?: ProjectsWorkspaceState;
};

function syncLinkedCrewCommitmentsMemory(payments: CrewPaymentRecord[]) {
  const payables = globalForCrew.__cmcsFinancePayablesStore;
  if (!payables?.crewCommitments) return;
  payables.crewCommitments = payables.crewCommitments.map((c) =>
    recalculateCrewCommitment(c, payments),
  );
  payables.updatedAt = new Date().toISOString();
}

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

export function getCrewMemoryStore(): CrewWorkspacePayload {
  if (!globalForCrew.__cmcsCrewStore) {
    globalForCrew.__cmcsCrewStore = buildInitialCrewWorkspaceState();
  }
  return globalForCrew.__cmcsCrewStore;
}

function getMemoryStore(): CrewWorkspacePayload {
  return getCrewMemoryStore();
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function mapStaffRow(r: any): CrewStaffMember {
  return {
    id: r.id,
    staffCode: r.staff_code,
    prefix: r.prefix ?? "Mr.",
    fullName: r.full_name,
    photoUrl: r.photo_url ?? "",
    staffType: r.staff_type,
    designation: r.designation,
    mobile: r.mobile ?? "",
    telephone: r.telephone ?? "",
    email: r.email ?? "",
    city: r.city ?? "",
    country: r.country ?? "Afghanistan",
    address: r.address ?? "",
    experience: r.experience ?? "",
    professionalBio: r.professional_bio ?? "",
    skills: Array.isArray(r.skills) ? r.skills : [],
    supplierName: r.supplier_name ?? "",
    companyName: r.company_name ?? "",
    managedBy: r.managed_by ?? "Head of Operations",
    portfolioDocuments: Array.isArray(r.portfolio_documents) ? r.portfolio_documents : [],
    availabilityStatus: r.availability_status,
    recordStatus: r.record_status,
    createdBy: r.created_by ?? "",
    createdAt: String(r.created_at ?? "").slice(0, 10),
    updatedAt: String(r.updated_at ?? "").slice(0, 10),
  };
}

function mapAllocationRow(r: any): ProjectCrewAllocation {
  return {
    id: r.id,
    allocationCode: r.allocation_code,
    staffId: r.staff_id,
    staffCode: r.staff_code ?? "",
    staffName: r.staff_name ?? "",
    staffType: r.staff_type ?? "Freelancer",
    staffDesignation: r.staff_designation ?? "",
    projectId: r.project_id,
    projectName: r.project_name,
    projectStatus: r.project_status ?? "In Progress",
    responsibility: r.responsibility,
    startDate: String(r.start_date).slice(0, 10),
    endDate: String(r.end_date).slice(0, 10),
    paymentModel: r.payment_model,
    currency: r.currency ?? "AFN",
    units: Number(r.units ?? 1),
    agreedRate: Number(r.agreed_rate ?? 0),
    estimatedTotalFee: Number(r.estimated_total_fee ?? 0),
    milestones: Array.isArray(r.milestones) ? r.milestones : [],
    allocationStatus: r.allocation_status,
    notes: r.notes ?? "",
    createdBy: r.created_by ?? "Wali Khan",
    createdAt: String(r.created_at ?? "").slice(0, 10),
    updatedAt: String(r.updated_at ?? "").slice(0, 10),
  };
}

function mapTxRow(r: any): CrewPaymentTransaction {
  return {
    id: r.id,
    paymentRecordId: r.payment_record_id,
    transactionCode: r.transaction_code,
    paymentDate: String(r.payment_date).slice(0, 10),
    amount: Number(r.amount ?? 0),
    currency: r.currency ?? "AFN",
    paymentMethod: r.payment_method ?? "Bank Transfer",
    referenceNumber: r.reference_number ?? "",
    receiptName: r.receipt_name ?? "",
    receiptData: r.receipt_data || undefined,
    notes: r.notes ?? "",
    recordedBy: r.recorded_by ?? "",
    createdAt: String(r.created_at ?? "").slice(0, 10),
  };
}

function mapPaymentRow(r: any, transactions: CrewPaymentTransaction[]): CrewPaymentRecord {
  const approvedAmount = Number(r.approved_amount ?? 0);
  const paidAmount =
    transactions.length > 0
      ? Number(transactions.reduce((sum, tx) => sum + tx.amount, 0).toFixed(2))
      : Number(r.paid_amount ?? 0);
  const outstandingAmount =
    r.approval_status === "Approved"
      ? Number(Math.max(0, approvedAmount - paidAmount).toFixed(2))
      : 0;
  return {
    id: r.id,
    recordCode: r.record_code,
    recordType: r.record_type,
    staffId: r.staff_id,
    staffCode: r.staff_code ?? "",
    staffName: r.staff_name ?? "",
    staffType: r.staff_type ?? "Freelancer",
    staffDesignation: r.staff_designation ?? "",
    projectId: r.project_id,
    projectName: r.project_name,
    allocationId: r.allocation_id,
    allocationCode: r.allocation_code ?? "",
    allocationTotalFee: Number(r.allocation_total_fee ?? 0),
    responsibility: r.responsibility ?? "",
    invoiceNumber: r.invoice_number ?? "",
    documentDate: String(r.document_date).slice(0, 10),
    currency: r.currency ?? "AFN",
    requestedAmount: Number(r.requested_amount ?? 0),
    approvedAmount,
    paidAmount,
    outstandingAmount,
    verificationStatus: r.verification_status,
    approvalStatus: r.approval_status,
    paymentStatus: r.payment_status,
    attachmentName: r.attachment_name ?? "",
    attachmentData: r.attachment_data || undefined,
    notes: r.notes ?? "",
    rejectionReason: r.rejection_reason ?? "",
    submittedBy: r.submitted_by ?? "",
    verifiedBy: r.verified_by ?? "",
    verifiedAt: r.verified_at ? String(r.verified_at).slice(0, 10) : undefined,
    approvedBy: r.approved_by ?? "",
    approvedAt: r.approved_at ? String(r.approved_at).slice(0, 10) : undefined,
    createdAt: String(r.created_at ?? "").slice(0, 10),
    updatedAt: String(r.updated_at ?? "").slice(0, 10),
    transactions,
  };
}

async function insertAuditPg(
  client: PoolClient,
  entry: Omit<CrewAuditEntry, "id" | "createdAt">,
) {
  await client.query(
    `INSERT INTO crew_audit_logs (entity_type, entity_id, entity_label, action, summary, actor_name, actor_role)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      entry.entityType,
      entry.entityId,
      entry.entityLabel,
      entry.action,
      entry.summary,
      entry.actorName,
      entry.actorRole,
    ],
  );
}

function appendAuditMemory(
  store: CrewWorkspacePayload,
  entry: Omit<CrewAuditEntry, "id" | "createdAt">,
) {
  store.auditLogs.unshift({
    id: `aud-${randomUUID()}`,
    ...entry,
    createdAt: todayIso(),
  });
}

async function ensurePostgresSeeded() {
  if (pgSeedAttempted) return;
  pgSeedAttempted = true;
  const existing = await query<{ count: string }>("SELECT COUNT(*) AS count FROM crew_staff");
  if (Number(existing[0]?.count ?? 0) > 0) return;

  const seed = buildInitialCrewWorkspaceState();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const staffIdMap = new Map<string, string>();
    for (const s of seed.staff) {
      const id = randomUUID();
      staffIdMap.set(s.id, id);
      await client.query(
        `INSERT INTO crew_staff (
           id, staff_code, prefix, full_name, photo_url, staff_type, designation,
           mobile, telephone, email, city, country, address, experience, professional_bio,
           skills, supplier_name, company_name, managed_by, portfolio_documents,
           availability_status, record_status, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17,$18,$19,$20::jsonb,$21,$22,$23)`,
        [
          id,
          s.staffCode,
          s.prefix,
          s.fullName,
          s.photoUrl,
          s.staffType,
          s.designation,
          s.mobile,
          s.telephone,
          s.email,
          s.city,
          s.country,
          s.address,
          s.experience,
          s.professionalBio,
          JSON.stringify(s.skills),
          s.supplierName,
          s.companyName,
          s.managedBy,
          JSON.stringify(s.portfolioDocuments),
          s.availabilityStatus,
          s.recordStatus,
          s.createdBy ?? "System Seed",
        ],
      );
    }

    const allocIdMap = new Map<string, string>();
    for (const a of seed.allocations) {
      const id = randomUUID();
      allocIdMap.set(a.id, id);
      await client.query(
        `INSERT INTO project_crew_allocations (
           id, allocation_code, staff_id, project_id, project_name, project_status,
           responsibility, start_date, end_date, payment_model, currency, units,
           agreed_rate, estimated_total_fee, milestones, allocation_status, notes, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18)`,
        [
          id,
          a.allocationCode,
          staffIdMap.get(a.staffId),
          a.projectId,
          a.projectName,
          a.projectStatus,
          a.responsibility,
          a.startDate,
          a.endDate,
          a.paymentModel,
          a.currency,
          a.units,
          a.agreedRate,
          a.estimatedTotalFee,
          JSON.stringify(a.milestones),
          a.allocationStatus,
          a.notes,
          a.createdBy,
        ],
      );
    }

    for (const p of seed.payments) {
      const pid = randomUUID();
      await client.query(
        `INSERT INTO crew_payment_records (
           id, record_code, record_type, staff_id, project_id, project_name, allocation_id,
           invoice_number, document_date, currency, requested_amount, approved_amount, paid_amount,
           verification_status, approval_status, payment_status, attachment_name, notes,
           rejection_reason, submitted_by, verified_by, verified_at, approved_by, approved_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
        [
          pid,
          p.recordCode,
          p.recordType,
          staffIdMap.get(p.staffId),
          p.projectId,
          p.projectName,
          allocIdMap.get(p.allocationId),
          p.invoiceNumber,
          p.documentDate,
          p.currency,
          p.requestedAmount,
          p.approvedAmount,
          p.paidAmount,
          p.verificationStatus,
          p.approvalStatus,
          p.paymentStatus,
          p.attachmentName,
          p.notes,
          p.rejectionReason,
          p.submittedBy,
          p.verifiedBy,
          p.verifiedAt ?? null,
          p.approvedBy,
          p.approvedAt ?? null,
        ],
      );
      for (const tx of p.transactions) {
        await client.query(
          `INSERT INTO crew_payment_transactions (
             id, payment_record_id, transaction_code, payment_date, amount, currency,
             payment_method, reference_number, receipt_name, notes, recorded_by
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            randomUUID(),
            pid,
            tx.transactionCode,
            tx.paymentDate,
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
    }

    for (const log of seed.auditLogs) {
      await insertAuditPg(client, {
        entityType: log.entityType,
        entityId: log.entityId,
        entityLabel: log.entityLabel,
        action: log.action,
        summary: log.summary,
        actorName: log.actorName,
        actorRole: log.actorRole,
      });
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function getCrewWorkspace(): Promise<{
  source: "postgres" | "workspace-store";
  data: CrewWorkspacePayload;
}> {
  if (!isPostgresConfigured()) {
    return { source: "workspace-store", data: getMemoryStore() };
  }

  try {
    await ensurePostgresSeeded();

    const [staffRows, allocRows, paymentRows, txRows, auditRows] = await Promise.all([
      query<any>("SELECT * FROM crew_staff WHERE deleted_at IS NULL ORDER BY staff_code ASC"),
      query<any>(
        `SELECT a.*, s.staff_code, s.full_name AS staff_name, s.staff_type, s.designation AS staff_designation
         FROM project_crew_allocations a
         JOIN crew_staff s ON s.id = a.staff_id
         ORDER BY a.start_date DESC, a.allocation_code DESC`,
      ),
      query<any>(
        `SELECT r.*, s.staff_code, s.full_name AS staff_name, s.staff_type, s.designation AS staff_designation,
                a.allocation_code, a.estimated_total_fee AS allocation_total_fee, a.responsibility
         FROM crew_payment_records r
         JOIN crew_staff s ON s.id = r.staff_id
         JOIN project_crew_allocations a ON a.id = r.allocation_id
         ORDER BY r.created_at DESC, r.record_code DESC`,
      ),
      query<any>("SELECT * FROM crew_payment_transactions ORDER BY payment_date DESC, created_at DESC"),
      query<any>("SELECT * FROM crew_audit_logs ORDER BY created_at DESC LIMIT 120"),
    ]);

    const txByRecord = new Map<string, CrewPaymentTransaction[]>();
    for (const row of txRows) {
      const mapped = mapTxRow(row);
      const list = txByRecord.get(mapped.paymentRecordId) ?? [];
      list.push(mapped);
      txByRecord.set(mapped.paymentRecordId, list);
    }

    return {
      source: "postgres",
      data: {
        staff: staffRows.map(mapStaffRow),
        allocations: allocRows.map(mapAllocationRow),
        payments: paymentRows.map((r) => mapPaymentRow(r, txByRecord.get(r.id) ?? [])),
        auditLogs: auditRows.map((r) => ({
          id: r.id,
          entityType: r.entity_type,
          entityId: r.entity_id,
          entityLabel: r.entity_label,
          action: r.action,
          summary: r.summary,
          actorName: r.actor_name,
          actorRole: r.actor_role,
          createdAt: String(r.created_at ?? "").slice(0, 10),
        })),
      },
    };
  } catch (err) {
    if (isConnectionFailure(err)) {
      pgUnavailable = true;
      return { source: "workspace-store", data: getMemoryStore() };
    }
    throw err;
  }
}

export interface UpsertStaffInput {
  id?: string;
  prefix?: string;
  fullName: string;
  photoUrl?: string;
  staffType: CrewStaffType;
  designation: string;
  mobile?: string;
  telephone?: string;
  email?: string;
  city?: string;
  country?: string;
  address?: string;
  experience?: string;
  professionalBio?: string;
  skills?: string[];
  supplierName?: string;
  companyName?: string;
  managedBy?: string;
  portfolioDocuments?: CrewPortfolioDocument[];
  availabilityStatus: CrewAvailability;
  recordStatus: CrewRecordStatus;
}

export async function upsertCrewStaff(
  input: UpsertStaffInput,
  actor: { name: string; role: string },
): Promise<CrewStaffMember> {
  if (!isPostgresConfigured()) {
    const store = getMemoryStore();
    const now = todayIso();
    if (input.id) {
      const idx = store.staff.findIndex((s) => s.id === input.id);
      if (idx === -1) throw new CrewDomainError(404, "STAFF_NOT_FOUND", "Staff member not found.");
      const updated: CrewStaffMember = {
        ...store.staff[idx],
        prefix: input.prefix ?? store.staff[idx].prefix,
        fullName: input.fullName.trim(),
        photoUrl: input.photoUrl ?? store.staff[idx].photoUrl,
        staffType: input.staffType,
        designation: input.designation.trim(),
        mobile: input.mobile?.trim() ?? "",
        telephone: input.telephone?.trim() ?? "",
        email: input.email?.trim() ?? "",
        city: input.city?.trim() ?? "",
        country: input.country?.trim() || "Afghanistan",
        address: input.address?.trim() ?? "",
        experience: input.experience?.trim() ?? "",
        professionalBio: input.professionalBio?.trim() ?? "",
        skills: input.skills ?? [],
        supplierName: input.supplierName?.trim() ?? "",
        companyName: input.companyName?.trim() ?? "",
        managedBy: input.managedBy?.trim() || "Head of Operations",
        portfolioDocuments: input.portfolioDocuments ?? store.staff[idx].portfolioDocuments,
        availabilityStatus: input.availabilityStatus,
        recordStatus: input.recordStatus,
        updatedAt: now,
      };
      store.staff[idx] = updated;
      // Sync display snapshots on active allocations/records
      store.allocations = store.allocations.map((a) =>
        a.staffId === updated.id
          ? {
              ...a,
              staffName: updated.fullName,
              staffType: updated.staffType,
              staffDesignation: updated.designation,
            }
          : a,
      );
      store.payments = store.payments.map((p) =>
        p.staffId === updated.id
          ? {
              ...p,
              staffName: updated.fullName,
              staffType: updated.staffType,
              staffDesignation: updated.designation,
            }
          : p,
      );
      appendAuditMemory(store, {
        entityType: "CrewStaff",
        entityId: updated.id,
        entityLabel: `${updated.staffCode} · ${updated.fullName}`,
        action: "Updated Staff Profile",
        summary: `Updated ${updated.staffType} profile for ${updated.fullName} (${updated.designation}).`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      return updated;
    }

    const staffCode = deriveNextSequentialCode(
      store.staff.map((s) => s.staffCode),
      "STF-",
    );
    const created: CrewStaffMember = {
      id: `stf-${randomUUID()}`,
      staffCode,
      prefix: input.prefix ?? "Mr.",
      fullName: input.fullName.trim(),
      photoUrl: input.photoUrl ?? "",
      staffType: input.staffType,
      designation: input.designation.trim(),
      mobile: input.mobile?.trim() ?? "",
      telephone: input.telephone?.trim() ?? "",
      email: input.email?.trim() ?? "",
      city: input.city?.trim() ?? "",
      country: input.country?.trim() || "Afghanistan",
      address: input.address?.trim() ?? "",
      experience: input.experience?.trim() ?? "",
      professionalBio: input.professionalBio?.trim() ?? "",
      skills: input.skills ?? [],
      supplierName: input.supplierName?.trim() ?? "",
      companyName: input.companyName?.trim() ?? "",
      managedBy: input.managedBy?.trim() || "Head of Operations",
      portfolioDocuments: input.portfolioDocuments ?? [],
      availabilityStatus: input.availabilityStatus,
      recordStatus: input.recordStatus,
      createdBy: actor.name,
      createdAt: now,
      updatedAt: now,
    };
    store.staff.push(created);
    appendAuditMemory(store, {
      entityType: "CrewStaff",
      entityId: created.id,
      entityLabel: `${created.staffCode} · ${created.fullName}`,
      action: "Created Staff Profile",
      summary: `Registered ${created.staffType} ${created.fullName} (${created.designation}) with ID ${created.staffCode}.`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    return created;
  }

  await ensurePostgresSeeded();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    let row: any;
    if (input.id) {
      const res = await client.query(
        `UPDATE crew_staff SET
           prefix = COALESCE($2, prefix),
           full_name = $3,
           photo_url = $4,
           staff_type = $5,
           designation = $6,
           mobile = $7,
           telephone = $8,
           email = $9,
           city = $10,
           country = $11,
           address = $12,
           experience = $13,
           professional_bio = $14,
           skills = $15::jsonb,
           supplier_name = $16,
           company_name = $17,
           managed_by = $18,
           portfolio_documents = $19::jsonb,
           availability_status = $20,
           record_status = $21
         WHERE id = $1 AND deleted_at IS NULL
         RETURNING *`,
        [
          input.id,
          input.prefix ?? "Mr.",
          input.fullName.trim(),
          input.photoUrl ?? "",
          input.staffType,
          input.designation.trim(),
          input.mobile?.trim() ?? "",
          input.telephone?.trim() ?? "",
          input.email?.trim() ?? "",
          input.city?.trim() ?? "",
          input.country?.trim() || "Afghanistan",
          input.address?.trim() ?? "",
          input.experience?.trim() ?? "",
          input.professionalBio?.trim() ?? "",
          JSON.stringify(input.skills ?? []),
          input.supplierName?.trim() ?? "",
          input.companyName?.trim() ?? "",
          input.managedBy?.trim() || "Head of Operations",
          JSON.stringify(input.portfolioDocuments ?? []),
          input.availabilityStatus,
          input.recordStatus,
        ],
      );
      if (res.rows.length === 0) {
        throw new CrewDomainError(404, "STAFF_NOT_FOUND", "Staff member not found.");
      }
      row = res.rows[0];
      await insertAuditPg(client, {
        entityType: "CrewStaff",
        entityId: row.id,
        entityLabel: `${row.staff_code} · ${row.full_name}`,
        action: "Updated Staff Profile",
        summary: `Updated ${row.staff_type} profile for ${row.full_name} (${row.designation}).`,
        actorName: actor.name,
        actorRole: actor.role,
      });
    } else {
      const codesRes = await client.query("SELECT staff_code FROM crew_staff");
      const staffCode = deriveNextSequentialCode(
        codesRes.rows.map((r: any) => r.staff_code),
        "STF-",
      );
      const id = randomUUID();
      const res = await client.query(
        `INSERT INTO crew_staff (
           id, staff_code, prefix, full_name, photo_url, staff_type, designation,
           mobile, telephone, email, city, country, address, experience, professional_bio,
           skills, supplier_name, company_name, managed_by, portfolio_documents,
           availability_status, record_status, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17,$18,$19,$20::jsonb,$21,$22,$23)
         RETURNING *`,
        [
          id,
          staffCode,
          input.prefix ?? "Mr.",
          input.fullName.trim(),
          input.photoUrl ?? "",
          input.staffType,
          input.designation.trim(),
          input.mobile?.trim() ?? "",
          input.telephone?.trim() ?? "",
          input.email?.trim() ?? "",
          input.city?.trim() ?? "",
          input.country?.trim() || "Afghanistan",
          input.address?.trim() ?? "",
          input.experience?.trim() ?? "",
          input.professionalBio?.trim() ?? "",
          JSON.stringify(input.skills ?? []),
          input.supplierName?.trim() ?? "",
          input.companyName?.trim() ?? "",
          input.managedBy?.trim() || "Head of Operations",
          JSON.stringify(input.portfolioDocuments ?? []),
          input.availabilityStatus,
          input.recordStatus,
          actor.name,
        ],
      );
      row = res.rows[0];
      await insertAuditPg(client, {
        entityType: "CrewStaff",
        entityId: row.id,
        entityLabel: `${row.staff_code} · ${row.full_name}`,
        action: "Created Staff Profile",
        summary: `Registered ${row.staff_type} ${row.full_name} (${row.designation}) with ID ${row.staff_code}.`,
        actorName: actor.name,
        actorRole: actor.role,
      });
    }
    await client.query("COMMIT");
    return mapStaffRow(row);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteCrewStaff(
  staffId: string,
  actor: { name: string; role: string },
): Promise<void> {
  if (!isPostgresConfigured()) {
    const store = getMemoryStore();
    const target = store.staff.find((s) => s.id === staffId);
    if (!target) throw new CrewDomainError(404, "STAFF_NOT_FOUND", "Staff member not found.");
    const hasHistory =
      store.allocations.some((a) => a.staffId === staffId) ||
      store.payments.some((p) => p.staffId === staffId);
    if (hasHistory) {
      throw new CrewDomainError(
        409,
        "STAFF_HAS_HISTORY",
        "Cannot delete staff with historical project allocations or payment records. Mark status Inactive instead.",
      );
    }
    store.staff = store.staff.filter((s) => s.id !== staffId);
    appendAuditMemory(store, {
      entityType: "CrewStaff",
      entityId: target.id,
      entityLabel: `${target.staffCode} · ${target.fullName}`,
      action: "Deleted Staff Profile",
      summary: `Removed unused staff profile ${target.fullName} (${target.staffCode}).`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    return;
  }

  await ensurePostgresSeeded();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const targetRes = await client.query(
      "SELECT * FROM crew_staff WHERE id = $1 AND deleted_at IS NULL",
      [staffId],
    );
    if (targetRes.rows.length === 0) {
      throw new CrewDomainError(404, "STAFF_NOT_FOUND", "Staff member not found.");
    }
    const target = targetRes.rows[0];
    const [allocCnt, payCnt] = await Promise.all([
      client.query("SELECT COUNT(*) AS cnt FROM project_crew_allocations WHERE staff_id = $1", [staffId]),
      client.query("SELECT COUNT(*) AS cnt FROM crew_payment_records WHERE staff_id = $1", [staffId]),
    ]);
    if (Number(allocCnt.rows[0]?.cnt ?? 0) > 0 || Number(payCnt.rows[0]?.cnt ?? 0) > 0) {
      throw new CrewDomainError(
        409,
        "STAFF_HAS_HISTORY",
        "Cannot delete staff with historical project allocations or payment records. Mark status Inactive instead.",
      );
    }
    await client.query("UPDATE crew_staff SET deleted_at = CURRENT_TIMESTAMP WHERE id = $1", [staffId]);
    await insertAuditPg(client, {
      entityType: "CrewStaff",
      entityId: target.id,
      entityLabel: `${target.staff_code} · ${target.full_name}`,
      action: "Deleted Staff Profile",
      summary: `Removed unused staff profile ${target.full_name} (${target.staff_code}).`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export interface CreateAllocationInput {
  staffId: string;
  projectId: string;
  projectName: string;
  projectStatus?: string;
  responsibility: string;
  startDate: string;
  endDate: string;
  paymentModel: CrewPaymentModel;
  currency: CrewCurrency;
  units: number;
  agreedRate: number;
  milestones?: CrewMilestoneItem[];
  allocationStatus?: CrewAllocationStatus;
  notes?: string;
}

export async function createProjectCrewAllocation(
  input: CreateAllocationInput,
  actor: { name: string; role: string },
): Promise<ProjectCrewAllocation> {
  const workspace = await getCrewWorkspace();
  const staffMember = workspace.data.staff.find((s) => s.id === input.staffId);
  const check = checkCrewAllocationConflicts({
    staff: staffMember,
    allocations: workspace.data.allocations,
    staffId: input.staffId,
    startDate: input.startDate,
    endDate: input.endDate,
  });

  if (!check.eligible) {
    throw new CrewDomainError(
      409,
      "ALLOCATION_CONFLICT",
      check.blockingReason || "Staff member is unavailable or has a conflicting project allocation.",
      { conflicts: check.conflicts },
    );
  }

  const fee = calculateAllocationFee({
    paymentModel: input.paymentModel,
    units: input.units,
    agreedRate: input.agreedRate,
    milestones: input.milestones,
  });
  const status: CrewAllocationStatus = input.allocationStatus ?? "Assigned";

  if (!isPostgresConfigured()) {
    const store = getMemoryStore();
    const allocationCode = deriveNextSequentialCode(
      store.allocations.map((a) => a.allocationCode),
      "CRW-",
    );
    const now = todayIso();
    const created: ProjectCrewAllocation = {
      id: `alc-${randomUUID()}`,
      allocationCode,
      staffId: staffMember!.id,
      staffCode: staffMember!.staffCode,
      staffName: staffMember!.fullName,
      staffType: staffMember!.staffType,
      staffDesignation: staffMember!.designation,
      projectId: input.projectId,
      projectName: input.projectName,
      projectStatus: input.projectStatus ?? "In Progress",
      responsibility: input.responsibility.trim(),
      startDate: input.startDate,
      endDate: input.endDate,
      paymentModel: input.paymentModel,
      currency: input.currency,
      units: fee.units,
      agreedRate: fee.agreedRate,
      estimatedTotalFee: fee.estimatedTotalFee,
      milestones: input.milestones ?? [],
      allocationStatus: status,
      notes: input.notes?.trim() ?? "",
      createdBy: actor.name,
      createdAt: now,
      updatedAt: now,
    };
    store.allocations.unshift(created);
    appendAuditMemory(store, {
      entityType: "ProjectCrewAllocation",
      entityId: created.id,
      entityLabel: `${created.allocationCode} · ${created.staffName}`,
      action: "Allocated Crew to Project",
      summary: `Allocated ${created.staffName} (${created.staffType} · ${created.staffDesignation}) to ${created.projectName} (${created.startDate} to ${created.endDate}, ${created.paymentModel} = ${created.currency} ${created.estimatedTotalFee}).`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    return created;
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const codesRes = await client.query("SELECT allocation_code FROM project_crew_allocations");
    const allocationCode = deriveNextSequentialCode(
      codesRes.rows.map((r: any) => r.allocation_code),
      "CRW-",
    );
    const id = randomUUID();
    const res = await client.query(
      `INSERT INTO project_crew_allocations (
         id, allocation_code, staff_id, project_id, project_name, project_status,
         responsibility, start_date, end_date, payment_model, currency, units,
         agreed_rate, estimated_total_fee, milestones, allocation_status, notes, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18)
       RETURNING *`,
      [
        id,
        allocationCode,
        staffMember!.id,
        input.projectId,
        input.projectName,
        input.projectStatus ?? "In Progress",
        input.responsibility.trim(),
        input.startDate,
        input.endDate,
        input.paymentModel,
        input.currency,
        fee.units,
        fee.agreedRate,
        fee.estimatedTotalFee,
        JSON.stringify(input.milestones ?? []),
        status,
        input.notes?.trim() ?? "",
        actor.name,
      ],
    );
    const row = res.rows[0];
    await insertAuditPg(client, {
      entityType: "ProjectCrewAllocation",
      entityId: row.id,
      entityLabel: `${row.allocation_code} · ${staffMember!.fullName}`,
      action: "Allocated Crew to Project",
      summary: `Allocated ${staffMember!.fullName} to ${input.projectName} (${input.startDate} to ${input.endDate}, ${input.paymentModel} = ${input.currency} ${fee.estimatedTotalFee}).`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    await client.query("COMMIT");
    return mapAllocationRow({
      ...row,
      staff_code: staffMember!.staffCode,
      staff_name: staffMember!.fullName,
      staff_type: staffMember!.staffType,
      staff_designation: staffMember!.designation,
    });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export interface UpdateAllocationInput {
  responsibility?: string;
  startDate?: string;
  endDate?: string;
  paymentModel?: CrewPaymentModel;
  currency?: CrewCurrency;
  units?: number;
  agreedRate?: number;
  milestones?: CrewMilestoneItem[];
  allocationStatus?: CrewAllocationStatus;
  projectStatus?: string;
  notes?: string;
}

export async function updateProjectCrewAllocation(
  allocationId: string,
  input: UpdateAllocationInput,
  actor: { name: string; role: string },
): Promise<ProjectCrewAllocation> {
  const workspace = await getCrewWorkspace();
  const current = workspace.data.allocations.find((a) => a.id === allocationId);
  if (!current) {
    throw new CrewDomainError(404, "ALLOCATION_NOT_FOUND", "Project crew allocation not found.");
  }

  const nextStart = input.startDate ?? current.startDate;
  const nextEnd = input.endDate ?? current.endDate;
  const nextStatus = input.allocationStatus ?? current.allocationStatus;
  const nextModel = input.paymentModel ?? current.paymentModel;
  const nextUnits = input.units ?? current.units;
  const nextRate = input.agreedRate ?? current.agreedRate;
  const nextMilestones = input.milestones ?? current.milestones;

  if (nextStatus === "Assigned" || nextStatus === "In Progress") {
    const staffMember = workspace.data.staff.find((s) => s.id === current.staffId);
    const check = checkCrewAllocationConflicts({
      staff: staffMember,
      allocations: workspace.data.allocations,
      staffId: current.staffId,
      startDate: nextStart,
      endDate: nextEnd,
      excludeAllocationId: allocationId,
    });
    if (!check.eligible) {
      throw new CrewDomainError(
        409,
        "ALLOCATION_CONFLICT",
        check.blockingReason || "Allocation dates conflict with another active project assignment.",
        { conflicts: check.conflicts },
      );
    }
  }

  const linkedPayments = workspace.data.payments.filter(
    (p) =>
      p.allocationId === allocationId &&
      p.verificationStatus !== "Rejected" &&
      p.approvalStatus !== "Rejected",
  );
  const fee = calculateAllocationFee({
    paymentModel: nextModel,
    units: nextUnits,
    agreedRate: nextRate,
    milestones: nextMilestones,
  });

  if (nextStatus === "Cancelled" && linkedPayments.some((p) => p.approvalStatus === "Approved" || p.paidAmount > 0)) {
    throw new CrewDomainError(
      409,
      "ALLOCATION_HAS_APPROVED_PAYMENTS",
      "Cannot cancel an allocation with approved or paid Finance transactions.",
    );
  }

  const alreadyBilled = linkedPayments.reduce((sum, p) => sum + p.requestedAmount, 0);
  if (fee.estimatedTotalFee + 0.005 < alreadyBilled) {
    throw new CrewDomainError(
      409,
      "FEE_BELOW_BILLED_AMOUNT",
      `Agreed fee (${fee.estimatedTotalFee}) cannot be reduced below already submitted Finance records (${alreadyBilled}).`,
    );
  }

  if (!isPostgresConfigured()) {
    const store = getMemoryStore();
    const idx = store.allocations.findIndex((a) => a.id === allocationId);
    const updated: ProjectCrewAllocation = {
      ...store.allocations[idx],
      responsibility: input.responsibility?.trim() ?? current.responsibility,
      startDate: nextStart,
      endDate: nextEnd,
      paymentModel: nextModel,
      currency: input.currency ?? current.currency,
      units: fee.units,
      agreedRate: fee.agreedRate,
      estimatedTotalFee: fee.estimatedTotalFee,
      milestones: nextMilestones,
      allocationStatus: nextStatus,
      projectStatus: input.projectStatus ?? current.projectStatus,
      notes: input.notes !== undefined ? input.notes.trim() : current.notes,
      updatedAt: todayIso(),
    };
    store.allocations[idx] = updated;
    appendAuditMemory(store, {
      entityType: "ProjectCrewAllocation",
      entityId: updated.id,
      entityLabel: `${updated.allocationCode} · ${updated.staffName}`,
      action:
        nextStatus !== current.allocationStatus
          ? `Allocation Status: ${nextStatus}`
          : "Updated Crew Allocation",
      summary: `Updated ${updated.allocationCode} (${updated.projectName}) — status ${updated.allocationStatus}, agreed fee ${updated.currency} ${updated.estimatedTotalFee}.`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    return updated;
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(
      `UPDATE project_crew_allocations SET
         responsibility = $2,
         start_date = $3,
         end_date = $4,
         payment_model = $5,
         currency = $6,
         units = $7,
         agreed_rate = $8,
         estimated_total_fee = $9,
         milestones = $10::jsonb,
         allocation_status = $11,
         project_status = $12,
         notes = $13
       WHERE id = $1
       RETURNING *`,
      [
        allocationId,
        input.responsibility?.trim() ?? current.responsibility,
        nextStart,
        nextEnd,
        nextModel,
        input.currency ?? current.currency,
        fee.units,
        fee.agreedRate,
        fee.estimatedTotalFee,
        JSON.stringify(nextMilestones),
        nextStatus,
        input.projectStatus ?? current.projectStatus,
        input.notes !== undefined ? input.notes.trim() : current.notes,
      ],
    );
    const row = res.rows[0];
    await insertAuditPg(client, {
      entityType: "ProjectCrewAllocation",
      entityId: row.id,
      entityLabel: `${row.allocation_code} · ${current.staffName}`,
      action:
        nextStatus !== current.allocationStatus
          ? `Allocation Status: ${nextStatus}`
          : "Updated Crew Allocation",
      summary: `Updated ${row.allocation_code} (${current.projectName}) — status ${nextStatus}, agreed fee ${row.currency} ${fee.estimatedTotalFee}.`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    await client.query("COMMIT");
    return mapAllocationRow({
      ...row,
      staff_code: current.staffCode,
      staff_name: current.staffName,
      staff_type: current.staffType,
      staff_designation: current.staffDesignation,
    });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export interface CreateCrewPaymentInput {
  allocationId: string;
  recordType: CrewPaymentRecordType;
  invoiceNumber?: string;
  documentDate: string;
  requestedAmount: number;
  attachmentName?: string;
  attachmentData?: string;
  notes?: string;
}

export async function createCrewPaymentRecord(
  input: CreateCrewPaymentInput,
  actor: { name: string; role: string },
): Promise<CrewPaymentRecord> {
  const workspace = await getCrewWorkspace();
  const allocation = workspace.data.allocations.find((a) => a.id === input.allocationId);
  if (!allocation) {
    throw new CrewDomainError(404, "ALLOCATION_NOT_FOUND", "Linked crew allocation not found.");
  }

  const projectsMem = globalForCrew.__cmcsProjectsStore;
  const linkedProject = projectsMem?.projects.find((p) => p.id === allocation.projectId);
  if (
    linkedProject &&
    linkedProject.approvalStatus &&
    linkedProject.approvalStatus !== "Approved"
  ) {
    throw new CrewDomainError(
      409,
      "UNAPPROVED_PROJECT",
      `Project ${linkedProject.id} is "${linkedProject.approvalStatus}". Draft and unapproved projects cannot process crew payables.`,
    );
  }
  if (allocation.notes.toLowerCase().includes("provisional hold")) {
    throw new CrewDomainError(
      409,
      "UNAPPROVED_PROJECT",
      `Allocation ${allocation.allocationCode} is a provisional hold on an unapproved project and cannot be billed.`,
    );
  }

  const matchingCommitment = globalForCrew.__cmcsFinancePayablesStore?.crewCommitments.find(
    (c) =>
      c.commitmentStatus !== "Cancelled" &&
      (c.crewAllocationId === allocation.id ||
        c.projectAllocationId === allocation.id ||
        (c.projectId === allocation.projectId && c.staffId === allocation.staffId)),
  );

  if (!isAllocationEligibleForFinance(allocation, Boolean(matchingCommitment))) {
    throw new CrewDomainError(
      409,
      "ALLOCATION_NOT_ELIGIBLE",
      `Allocation ${allocation.allocationCode} must belong to an approved project commitment or be marked Completed before financial processing.`,
    );
  }

  const cleanInvoiceNumber = input.invoiceNumber?.trim() ?? "";
  if (input.recordType === "External Invoice" && !cleanInvoiceNumber) {
    throw new CrewDomainError(
      400,
      "INVOICE_NUMBER_REQUIRED",
      "External Invoice submissions require an invoice number.",
    );
  }

  if (cleanInvoiceNumber) {
    const duplicate = workspace.data.payments.find(
      (p) =>
        p.invoiceNumber.trim().toLowerCase() === cleanInvoiceNumber.toLowerCase() &&
        p.verificationStatus !== "Rejected" &&
        p.approvalStatus !== "Rejected",
    );
    if (duplicate) {
      throw new CrewDomainError(
        409,
        "DUPLICATE_INVOICE",
        `Duplicate invoice detected: "${cleanInvoiceNumber}" is already recorded on ${duplicate.recordCode} (${duplicate.staffName}).`,
      );
    }
  }

  const allowance = computeRemainingBillableForAllocation(allocation, workspace.data.payments);
  const requestedAmount = Number(input.requestedAmount);
  if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
    throw new CrewDomainError(400, "INVALID_AMOUNT", "Requested amount must be greater than zero.");
  }
  if (requestedAmount > allowance.remainingBillable + 0.005) {
    throw new CrewDomainError(
      409,
      "OVERBILLING_PREVENTED",
      `Overbilling prevented: requested ${allocation.currency} ${requestedAmount} exceeds remaining billable allocation balance (${allocation.currency} ${allowance.remainingBillable} of ${allocation.currency} ${allowance.totalAgreed}).`,
    );
  }

  const codePrefix =
    input.recordType === "External Invoice"
      ? "CINV-"
      : input.recordType === "Advance"
        ? "CADV-"
        : "CVOU-";

  if (!isPostgresConfigured()) {
    const store = getMemoryStore();
    const recordCode = deriveNextSequentialCode(
      store.payments.map((p) => p.recordCode),
      codePrefix,
    );
    const now = todayIso();
    const created: CrewPaymentRecord = {
      id: `cpay-${randomUUID()}`,
      recordCode,
      recordType: input.recordType,
      staffId: allocation.staffId,
      staffCode: allocation.staffCode,
      staffName: allocation.staffName,
      staffType: allocation.staffType,
      staffDesignation: allocation.staffDesignation,
      projectId: allocation.projectId,
      projectName: allocation.projectName,
      allocationId: allocation.id,
      allocationCode: allocation.allocationCode,
      commitmentId: matchingCommitment?.id,
      projectAllocationId: matchingCommitment?.projectAllocationId,
      allocationTotalFee: allocation.estimatedTotalFee,
      responsibility: allocation.responsibility,
      invoiceNumber: cleanInvoiceNumber,
      documentDate: input.documentDate,
      currency: allocation.currency,
      requestedAmount: Number(requestedAmount.toFixed(2)),
      approvedAmount: 0,
      paidAmount: 0,
      outstandingAmount: 0,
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
      createdAt: now,
      updatedAt: now,
      transactions: [],
    };
    store.payments.unshift(created);
    syncLinkedCrewCommitmentsMemory(store.payments);
    appendAuditMemory(store, {
      entityType: "PaymentRecord",
      entityId: created.id,
      entityLabel: `${created.recordCode} · ${created.staffName}`,
      action: `Submitted ${created.recordType}`,
      summary: `Recorded ${created.recordType} ${created.recordCode} for ${created.currency} ${created.requestedAmount} (${created.projectName} · ${created.allocationCode}).`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    return created;
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const codesRes = await client.query(
      "SELECT record_code FROM crew_payment_records WHERE record_type = $1",
      [input.recordType],
    );
    const recordCode = deriveNextSequentialCode(
      codesRes.rows.map((r: any) => r.record_code),
      codePrefix,
    );
    const id = randomUUID();
    const res = await client.query(
      `INSERT INTO crew_payment_records (
         id, record_code, record_type, staff_id, project_id, project_name, allocation_id,
         invoice_number, document_date, currency, requested_amount, approved_amount, paid_amount,
         verification_status, approval_status, payment_status, attachment_name, attachment_data,
         notes, submitted_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,0,0,'Pending Verification','Pending Approval','Unpaid',$12,$13,$14,$15)
       RETURNING *`,
      [
        id,
        recordCode,
        input.recordType,
        allocation.staffId,
        allocation.projectId,
        allocation.projectName,
        allocation.id,
        cleanInvoiceNumber,
        input.documentDate,
        allocation.currency,
        Number(requestedAmount.toFixed(2)),
        input.attachmentName?.trim() ?? "",
        input.attachmentData ?? "",
        input.notes?.trim() ?? "",
        actor.name,
      ],
    );
    const row = res.rows[0];
    await insertAuditPg(client, {
      entityType: "PaymentRecord",
      entityId: row.id,
      entityLabel: `${row.record_code} · ${allocation.staffName}`,
      action: `Submitted ${input.recordType}`,
      summary: `Recorded ${input.recordType} ${row.record_code} for ${allocation.currency} ${requestedAmount.toFixed(2)} (${allocation.projectName} · ${allocation.allocationCode}).`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    await client.query("COMMIT");
    return mapPaymentRow(
      {
        ...row,
        staff_code: allocation.staffCode,
        staff_name: allocation.staffName,
        staff_type: allocation.staffType,
        staff_designation: allocation.staffDesignation,
        allocation_code: allocation.allocationCode,
        allocation_total_fee: allocation.estimatedTotalFee,
        responsibility: allocation.responsibility,
      },
      [],
    );
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function processCrewPaymentAction(
  recordId: string,
  payload:
    | { action: "verify"; notes?: string }
    | { action: "reject_verification"; reason: string }
    | { action: "approve"; approvedAmount?: number; notes?: string }
    | { action: "reject_approval"; reason: string }
    | {
        action: "record_payment";
        paymentDate: string;
        amount: number;
        paymentMethod: string;
        referenceNumber?: string;
        receiptName?: string;
        receiptData?: string;
        notes?: string;
      },
  actor: { name: string; role: string },
): Promise<CrewPaymentRecord> {
  const workspace = await getCrewWorkspace();
  const record = workspace.data.payments.find((p) => p.id === recordId);
  if (!record) {
    throw new CrewDomainError(404, "PAYMENT_RECORD_NOT_FOUND", "Payment record not found.");
  }

  const now = todayIso();

  if (payload.action === "verify") {
    if (record.verificationStatus !== "Pending Verification") {
      throw new CrewDomainError(409, "INVALID_STATE", "Only Pending Verification records can be verified.");
    }
    if (!isPostgresConfigured()) {
      const store = getMemoryStore();
      const idx = store.payments.findIndex((p) => p.id === recordId);
      store.payments[idx] = {
        ...record,
        verificationStatus: "Verified",
        verifiedBy: actor.name,
        verifiedAt: now,
        notes: payload.notes ? `${record.notes ? `${record.notes} | ` : ""}${payload.notes}` : record.notes,
        updatedAt: now,
      };
      appendAuditMemory(store, {
        entityType: "PaymentRecord",
        entityId: record.id,
        entityLabel: `${record.recordCode} · ${record.staffName}`,
        action: "Invoice / Voucher Verified",
        summary: `Verified ${record.recordCode} for ${record.currency} ${record.requestedAmount}. Ready for approval.`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      return store.payments[idx];
    }

    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query(
        `UPDATE crew_payment_records
         SET verification_status = 'Verified', verified_by = $2, verified_at = CURRENT_TIMESTAMP,
             notes = CASE WHEN $3 <> '' THEN CONCAT(NULLIF(notes, ''), CASE WHEN notes <> '' THEN ' | ' ELSE '' END, $3) ELSE notes END
         WHERE id = $1 RETURNING *`,
        [recordId, actor.name, payload.notes?.trim() ?? ""],
      );
      await insertAuditPg(client, {
        entityType: "PaymentRecord",
        entityId: record.id,
        entityLabel: `${record.recordCode} · ${record.staffName}`,
        action: "Invoice / Voucher Verified",
        summary: `Verified ${record.recordCode} for ${record.currency} ${record.requestedAmount}.`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      await client.query("COMMIT");
      return mapPaymentRow(
        {
          ...res.rows[0],
          staff_code: record.staffCode,
          staff_name: record.staffName,
          staff_type: record.staffType,
          staff_designation: record.staffDesignation,
          allocation_code: record.allocationCode,
          allocation_total_fee: record.allocationTotalFee,
          responsibility: record.responsibility,
        },
        record.transactions,
      );
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  if (payload.action === "reject_verification" || payload.action === "reject_approval") {
    if (record.paidAmount > 0) {
      throw new CrewDomainError(409, "CANNOT_REJECT_PAID", "Cannot reject a record that already has recorded settlements.");
    }
    const isVerification = payload.action === "reject_verification";
    if (!isPostgresConfigured()) {
      const store = getMemoryStore();
      const idx = store.payments.findIndex((p) => p.id === recordId);
      store.payments[idx] = {
        ...record,
        verificationStatus: isVerification ? "Rejected" : record.verificationStatus,
        approvalStatus: "Rejected",
        rejectionReason: payload.reason.trim(),
        updatedAt: now,
      };
      syncLinkedCrewCommitmentsMemory(store.payments);
      appendAuditMemory(store, {
        entityType: "PaymentRecord",
        entityId: record.id,
        entityLabel: `${record.recordCode} · ${record.staffName}`,
        action: isVerification ? "Verification Rejected" : "Approval Rejected",
        summary: `Rejected ${record.recordCode}: ${payload.reason.trim()}`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      return store.payments[idx];
    }

    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query(
        `UPDATE crew_payment_records
         SET verification_status = CASE WHEN $2 THEN 'Rejected' ELSE verification_status END,
             approval_status = 'Rejected',
             rejection_reason = $3
         WHERE id = $1 RETURNING *`,
        [recordId, isVerification, payload.reason.trim()],
      );
      await insertAuditPg(client, {
        entityType: "PaymentRecord",
        entityId: record.id,
        entityLabel: `${record.recordCode} · ${record.staffName}`,
        action: isVerification ? "Verification Rejected" : "Approval Rejected",
        summary: `Rejected ${record.recordCode}: ${payload.reason.trim()}`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      await client.query("COMMIT");
      return mapPaymentRow(
        {
          ...res.rows[0],
          staff_code: record.staffCode,
          staff_name: record.staffName,
          staff_type: record.staffType,
          staff_designation: record.staffDesignation,
          allocation_code: record.allocationCode,
          allocation_total_fee: record.allocationTotalFee,
          responsibility: record.responsibility,
        },
        record.transactions,
      );
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  if (payload.action === "approve") {
    if (record.verificationStatus !== "Verified") {
      throw new CrewDomainError(409, "MUST_VERIFY_FIRST", "Record must be Verified before Payment Approval.");
    }
    if (record.approvalStatus !== "Pending Approval") {
      throw new CrewDomainError(409, "ALREADY_DECIDED", "Payment approval decision has already been recorded.");
    }
    const approvedAmount = Number(payload.approvedAmount ?? record.requestedAmount);
    if (!Number.isFinite(approvedAmount) || approvedAmount <= 0 || approvedAmount > record.requestedAmount + 0.005) {
      throw new CrewDomainError(
        400,
        "INVALID_APPROVED_AMOUNT",
        `Approved amount must be between 0.01 and requested amount (${record.requestedAmount}).`,
      );
    }

    if (!isPostgresConfigured()) {
      const store = getMemoryStore();
      const idx = store.payments.findIndex((p) => p.id === recordId);
      store.payments[idx] = {
        ...record,
        approvalStatus: "Approved",
        approvedAmount: Number(approvedAmount.toFixed(2)),
        outstandingAmount: Number(approvedAmount.toFixed(2)),
        paymentStatus: "Unpaid",
        approvedBy: actor.name,
        approvedAt: now,
        notes: payload.notes ? `${record.notes ? `${record.notes} | ` : ""}${payload.notes}` : record.notes,
        updatedAt: now,
      };
      syncLinkedCrewCommitmentsMemory(store.payments);
      appendAuditMemory(store, {
        entityType: "PaymentRecord",
        entityId: record.id,
        entityLabel: `${record.recordCode} · ${record.staffName}`,
        action: "Approved for Payment",
        summary: `Approved ${record.recordCode} for ${record.currency} ${approvedAmount.toFixed(2)}.`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      return store.payments[idx];
    }

    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query(
        `UPDATE crew_payment_records
         SET approval_status = 'Approved', approved_amount = $2, approved_by = $3, approved_at = CURRENT_TIMESTAMP,
             payment_status = 'Unpaid',
             notes = CASE WHEN $4 <> '' THEN CONCAT(NULLIF(notes, ''), CASE WHEN notes <> '' THEN ' | ' ELSE '' END, $4) ELSE notes END
         WHERE id = $1 RETURNING *`,
        [recordId, Number(approvedAmount.toFixed(2)), actor.name, payload.notes?.trim() ?? ""],
      );
      await insertAuditPg(client, {
        entityType: "PaymentRecord",
        entityId: record.id,
        entityLabel: `${record.recordCode} · ${record.staffName}`,
        action: "Approved for Payment",
        summary: `Approved ${record.recordCode} for ${record.currency} ${approvedAmount.toFixed(2)}.`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      await client.query("COMMIT");
      return mapPaymentRow(
        {
          ...res.rows[0],
          staff_code: record.staffCode,
          staff_name: record.staffName,
          staff_type: record.staffType,
          staff_designation: record.staffDesignation,
          allocation_code: record.allocationCode,
          allocation_total_fee: record.allocationTotalFee,
          responsibility: record.responsibility,
        },
        record.transactions,
      );
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  // Record Settlement / Partial Payment
  if (record.approvalStatus !== "Approved") {
    throw new CrewDomainError(
      409,
      "MUST_APPROVE_BEFORE_PAYMENT",
      "Only Approved invoices or payment vouchers can receive payments.",
    );
  }

  const remaining = Number(Math.max(0, record.approvedAmount - record.paidAmount).toFixed(2));
  const payAmount = Number(payload.amount);
  if (!Number.isFinite(payAmount) || payAmount <= 0) {
    throw new CrewDomainError(400, "INVALID_PAYMENT_AMOUNT", "Payment amount must be greater than zero.");
  }
  if (payAmount > remaining + 0.005) {
    throw new CrewDomainError(
      409,
      "OVERPAYMENT_PREVENTED",
      `Overpayment prevented: ${record.currency} ${payAmount} exceeds outstanding balance of ${record.currency} ${remaining}.`,
    );
  }

  const newPaid = Number((record.paidAmount + payAmount).toFixed(2));
  const newOutstanding = Number(Math.max(0, record.approvedAmount - newPaid).toFixed(2));
  const newStatus = computeSettlementStatus(record.approvedAmount, newPaid);

  if (!isPostgresConfigured()) {
    const store = getMemoryStore();
    const allTxCodes = store.payments.flatMap((p) => p.transactions.map((t) => t.transactionCode));
    const txCode = deriveNextSequentialCode(allTxCodes, "PAY-");
    const newTx: CrewPaymentTransaction = {
      id: `ctx-${randomUUID()}`,
      paymentRecordId: record.id,
      transactionCode: txCode,
      paymentDate: payload.paymentDate,
      amount: Number(payAmount.toFixed(2)),
      currency: record.currency,
      paymentMethod: payload.paymentMethod.trim() || "Bank Transfer",
      referenceNumber: payload.referenceNumber?.trim() ?? "",
      receiptName: payload.receiptName?.trim() ?? "",
      receiptData: payload.receiptData,
      notes: payload.notes?.trim() ?? "",
      recordedBy: actor.name,
      createdAt: now,
    };
    const idx = store.payments.findIndex((p) => p.id === recordId);
    store.payments[idx] = {
      ...record,
      paidAmount: newPaid,
      outstandingAmount: newOutstanding,
      paymentStatus: newStatus,
      transactions: [newTx, ...record.transactions],
      updatedAt: now,
    };
    syncLinkedCrewCommitmentsMemory(store.payments);
    appendAuditMemory(store, {
      entityType: "PaymentTransaction",
      entityId: record.id,
      entityLabel: `${record.recordCode} · ${record.staffName}`,
      action: newStatus === "Paid" ? "Final Payment Settled" : "Partial Payment Recorded",
      summary: `Recorded ${txCode} of ${record.currency} ${payAmount.toFixed(2)} (${payload.paymentMethod}). Status: ${newStatus}, Outstanding: ${record.currency} ${newOutstanding.toFixed(2)}.`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    return store.payments[idx];
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const txCodesRes = await client.query("SELECT transaction_code FROM crew_payment_transactions");
    const txCode = deriveNextSequentialCode(
      txCodesRes.rows.map((r: any) => r.transaction_code),
      "PAY-",
    );
    const txId = randomUUID();
    const txInsert = await client.query(
      `INSERT INTO crew_payment_transactions (
         id, payment_record_id, transaction_code, payment_date, amount, currency,
         payment_method, reference_number, receipt_name, receipt_data, notes, recorded_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [
        txId,
        recordId,
        txCode,
        payload.paymentDate,
        Number(payAmount.toFixed(2)),
        record.currency,
        payload.paymentMethod.trim() || "Bank Transfer",
        payload.referenceNumber?.trim() ?? "",
        payload.receiptName?.trim() ?? "",
        payload.receiptData ?? "",
        payload.notes?.trim() ?? "",
        actor.name,
      ],
    );
    const recUpdate = await client.query(
      `UPDATE crew_payment_records
       SET paid_amount = $2, payment_status = $3
       WHERE id = $1 RETURNING *`,
      [recordId, newPaid, newStatus],
    );
    await insertAuditPg(client, {
      entityType: "PaymentTransaction",
      entityId: record.id,
      entityLabel: `${record.recordCode} · ${record.staffName}`,
      action: newStatus === "Paid" ? "Final Payment Settled" : "Partial Payment Recorded",
      summary: `Recorded ${txCode} of ${record.currency} ${payAmount.toFixed(2)} (${payload.paymentMethod}). Status: ${newStatus}, Outstanding: ${record.currency} ${newOutstanding.toFixed(2)}.`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    await client.query("COMMIT");
    return mapPaymentRow(
      {
        ...recUpdate.rows[0],
        staff_code: record.staffCode,
        staff_name: record.staffName,
        staff_type: record.staffType,
        staff_designation: record.staffDesignation,
        allocation_code: record.allocationCode,
        allocation_total_fee: record.allocationTotalFee,
        responsibility: record.responsibility,
      },
      [mapTxRow(txInsert.rows[0]), ...record.transactions],
    );
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
