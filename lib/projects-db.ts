import { randomUUID } from "crypto";
import type { PoolClient } from "pg";
import { db, isDatabaseConfigured, query } from "./db";
import { clientsSeed, projectsSeed, users } from "./dummy-data/mock-data";
import { getCrewMemoryStore, getCrewWorkspace } from "./crew-db";
import { getEquipmentMemoryStore, getEquipmentWorkspace, syncWorkspaceMutationPg } from "./equipment-db";
import { getServicesMemoryStore, getServicesWorkspace, syncServicesWorkspacePg } from "./services-db";
import { FinancePayablesError, syncPayableCommitmentsForProject } from "./finance-payables-db";
import { deriveNextSequentialCode as deriveCrewSeq } from "./crew-logic";
import { deriveNextSequentialCode as deriveEqpSeq } from "./equipment-logic";
import {
  calculateProjectFinancials,
  computeAllocationLineTotals,
  computeFlexibleCostSubtotal,
  getServiceCapacity,
  normalizeFlexibleCostItems,
  round2,
  validateProjectAllocations,
} from "./project-logic";
import {
  CatalogResourceOption,
  ProjectActivityRecord,
  ProjectBookingStatus,
  ProjectCurrency,
  ProjectDocumentRecord,
  ProjectRecordBundle,
  ProjectResourceAllocation,
  ProjectResourceSource,
  ProjectResourceType,
  ProjectUnitType,
  ProjectsWorkspaceState,
  ResourceConflictItem,
} from "./project-types";
import { Client, FlexibleCostItem, Project, ProjectApprovalStatus, ProjectProgressStatus, Status } from "./types";

export class ProjectDomainError extends Error {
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

const globalForProjects = globalThis as typeof globalThis & {
  __cmcsProjectsStore?: ProjectsWorkspaceState;
  __cmcsClientsStore?: Client[];
  __cmcsProjectsQueue?: Promise<unknown>;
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

/**
 * Serializes mutating operations in workspace-store mode so concurrent requests
 * never interleave availability checks and booking holds.
 */
async function withProjectLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = globalForProjects.__cmcsProjectsQueue ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  globalForProjects.__cmcsProjectsQueue = prev.then(() => current, () => current);
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

function buildInitialProjectsWorkspaceState(): ProjectsWorkspaceState {
  const projects: Project[] = projectsSeed.map((p) => {
    const matchedClient = clientsSeed.find(
      (c) => c.id === p.clientId || c.name.toLowerCase() === p.client.toLowerCase(),
    );
    return {
      ...p,
      clientId: p.clientId ?? matchedClient?.id,
      clientContactPerson: p.clientContactPerson ?? matchedClient?.contactPerson ?? "",
      clientPhone: p.clientPhone ?? matchedClient?.phone ?? "",
      clientEmail: p.clientEmail ?? matchedClient?.email ?? "",
      clientAddress: p.clientAddress ?? matchedClient?.address ?? "",
      currency: p.currency ?? "USD",
      exchangeRate: p.exchangeRate ?? 70,
      discountPercent: p.discountPercent ?? 0,
      additionalFees: p.additionalFees ?? 0,
      taxPercent: p.taxPercent ?? 0,
      version: p.version ?? "V1",
      validity: p.validity ?? "One Month",
      country: p.country ?? "Afghanistan",
      city: p.city ?? "Kabul",
      logisticsCosts: normalizeFlexibleCostItems(p.logisticsCosts),
      logisticsCostSubtotal: computeFlexibleCostSubtotal(p.logisticsCosts),
      additionalCosts: normalizeFlexibleCostItems(p.additionalCosts),
      additionalCostSubtotal: computeFlexibleCostSubtotal(p.additionalCosts),
      quotationId: p.quotationId ?? `QTN-${p.id.replace("PRJ-", "")}`,
    };
  });

  const activityLogs: ProjectActivityRecord[] = projects.map((p) => ({
    id: `pact-${p.id}-seed`,
    projectId: p.id,
    action: `Project ${p.approvalStatus ?? "Approved"}`,
    summary: `${p.name} initialized in directory (${p.approvalStatus ?? "Approved"} · ${p.progressStatus ?? p.status}).`,
    actorName: p.owner,
    actorRole: "hoo",
    createdAt: p.createdAt ?? p.start,
  }));

  return {
    projects,
    allocations: [],
    documents: [],
    activityLogs,
    updatedAt: new Date().toISOString(),
  };
}

function getProjectsMemoryStore(): ProjectsWorkspaceState {
  if (!globalForProjects.__cmcsProjectsStore) {
    globalForProjects.__cmcsProjectsStore = buildInitialProjectsWorkspaceState();
  }
  return globalForProjects.__cmcsProjectsStore;
}

export function getClientsMemoryStore(): Client[] {
  if (!globalForProjects.__cmcsClientsStore) {
    globalForProjects.__cmcsClientsStore = [...clientsSeed];
  }
  return globalForProjects.__cmcsClientsStore;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function nowIso(): string {
  return new Date().toISOString();
}

function mapProjectRow(r: any): Project {
  const approvalStatus = r.approval_status as ProjectApprovalStatus;
  const executionStatus = r.execution_status as Status;
  return {
    id: r.id,
    name: r.name,
    client: r.client_name,
    clientId: r.client_id ?? undefined,
    clientContactPerson: r.client_contact_person ?? "",
    clientPhone: r.client_phone ?? "",
    clientEmail: r.client_email ?? "",
    clientAddress: r.client_address ?? "",
    owner: r.owner,
    start: String(r.start_date).slice(0, 10),
    end: String(r.end_date).slice(0, 10),
    progress: Number(r.progress ?? 0),
    status: executionStatus,
    department: r.department ?? "Production",
    category: r.category ?? "Production",
    description: r.description ?? "",
    tvProgram: r.tv_program ?? "",
    version: r.version ?? "V1",
    validity: r.validity ?? "One Month",
    country: r.country ?? "Afghanistan",
    city: r.city ?? "Kabul",
    budget: Number(r.budget ?? 0),
    approvalStatus,
    progressStatus: (executionStatus === "Rejected" ? "Upcoming" : executionStatus) as ProjectProgressStatus,
    createdAt: String(r.created_at ?? "").slice(0, 10),
    currency: r.currency === "AFN" ? "AFN" : "USD",
    exchangeRate: Number(r.exchange_rate ?? 70),
    discountPercent: Number(r.discount_percent ?? 0),
    additionalFees: Number(r.additional_fees ?? 0),
    taxPercent: Number(r.tax_percent ?? 0),
    additionalCopyrightsCost: Number(r.additional_copyrights_cost ?? 0),
    additionalCopyrightsSelling: Number(r.additional_copyrights_selling ?? 0),
    additionalSuppliesCost: Number(r.additional_supplies_cost ?? 0),
    additionalSuppliesSelling: Number(r.additional_supplies_selling ?? 0),
    resourceCosts: Number(r.resource_costs ?? 0),
    sellingAmount: Number(r.selling_amount ?? 0),
    discount: Number(r.discount_amount ?? 0),
    tax: Number(r.tax_amount ?? 0),
    paymentTerms: r.payment_terms ?? "30 days",
    internalNotes: r.internal_notes ?? "",
    financialNotes: r.financial_notes ?? "",
    specialInstructions: r.special_instructions ?? "",
    restDays: Number(r.rest_days ?? 0),
    internalEquipmentRestPercent: Number(r.internal_equipment_rest_percent ?? 0),
    externalEquipmentRestPercent: Number(r.external_equipment_rest_percent ?? 0),
    internalEmployeesRestPercent: Number(r.internal_employees_rest_percent ?? 0),
    externalStaffRestPercent: Number(r.external_staff_rest_percent ?? 0),
    originalResourceSellingAmount: Number(r.original_resource_selling_amount ?? 0),
    restDeductionAmount: Number(r.rest_deduction_amount ?? 0),
    netResourceSellingAmount: Number(r.net_resource_selling_amount ?? 0),
    logisticsCosts: normalizeFlexibleCostItems(Array.isArray(r.logistics_costs) ? r.logistics_costs : []),
    logisticsCostSubtotal: Number(
      r.logistics_cost_subtotal ??
        computeFlexibleCostSubtotal(Array.isArray(r.logistics_costs) ? r.logistics_costs : []),
    ),
    additionalCosts: normalizeFlexibleCostItems(Array.isArray(r.additional_costs) ? r.additional_costs : []),
    additionalCostSubtotal: Number(
      r.additional_cost_subtotal ??
        computeFlexibleCostSubtotal(Array.isArray(r.additional_costs) ? r.additional_costs : []),
    ),
    quotationId: r.quotation_id ?? undefined,
    revisionComments: Array.isArray(r.revision_comments) ? r.revision_comments : [],
    submissionHistory: Array.isArray(r.submission_history) ? r.submission_history : [],
  };
}

function mapAllocationRow(r: any): ProjectResourceAllocation {
  return {
    id: r.id,
    allocationCode: r.allocation_code,
    projectId: r.project_id,
    resourceType: r.resource_type,
    resourceSource: r.resource_source,
    resourceId: r.resource_id,
    resourceLabel: r.resource_label,
    supplierId: r.supplier_id ?? undefined,
    supplierName: r.supplier_name ?? undefined,
    assignedFunction: r.assigned_function ?? "",
    quantity: Number(r.quantity ?? 1),
    unitType: r.unit_type,
    startDateTime: r.start_datetime,
    endDateTime: r.end_datetime,
    originalCurrency: r.original_currency === "AFN" ? "AFN" : "USD",
    costRate: Number(r.cost_rate ?? 0),
    sellingRate: Number(r.selling_rate ?? 0),
    exchangeRate: Number(r.exchange_rate ?? 70),
    discountPercent: Number(r.discount_percent ?? 0),
    taxPercent: Number(r.tax_percent ?? 0),
    totalCost: Number(r.total_cost ?? 0),
    totalSelling: Number(r.total_selling ?? 0),
    bookingStatus: r.booking_status,
    linkedCrewAllocationId: r.linked_crew_allocation_id ?? undefined,
    linkedEquipmentBookingId: r.linked_equipment_booking_id ?? undefined,
    linkedServiceAllocationId: r.linked_service_allocation_id ?? undefined,
    notes: r.notes ?? "",
    createdAt: String(r.created_at ?? "").slice(0, 10),
    updatedAt: String(r.updated_at ?? "").slice(0, 10),
  };
}

async function ensureProjectsPostgresSeeded() {
  if (pgSeedAttempted) return;
  pgSeedAttempted = true;
  await query(`
    ALTER TABLE projects
      ADD COLUMN IF NOT EXISTS rest_days INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS internal_equipment_rest_percent NUMERIC(6, 2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS external_equipment_rest_percent NUMERIC(6, 2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS internal_employees_rest_percent NUMERIC(6, 2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS external_staff_rest_percent NUMERIC(6, 2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS original_resource_selling_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS rest_deduction_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS net_resource_selling_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS logistics_costs JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS logistics_cost_subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS additional_costs JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS additional_cost_subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0
  `).catch(() => {});
  const existing = await query<{ count: string }>("SELECT COUNT(*) AS count FROM projects");
  if (Number(existing[0]?.count ?? 0) > 0) return;

  const seed = buildInitialProjectsWorkspaceState();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    for (const p of seed.projects) {
      await client.query(
        `INSERT INTO projects (
           id, project_code, name, client_id, client_name, client_contact_person,
           client_phone, client_email, client_address, owner, department, category,
           description, tv_program, version, validity, country, city, start_date, end_date,
           execution_status, approval_status, progress, currency, exchange_rate,
           discount_percent, additional_fees, tax_percent, resource_costs, selling_amount,
           discount_amount, tax_amount, budget, quotation_id, payment_terms,
           revision_comments, submission_history, created_by, created_at
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
           $21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36::jsonb,$37::jsonb,$38,$39
         ) ON CONFLICT (id) DO NOTHING`,
        [
          p.id,
          p.id,
          p.name,
          p.clientId ?? null,
          p.client,
          p.clientContactPerson ?? "",
          p.clientPhone ?? "",
          p.clientEmail ?? "",
          p.clientAddress ?? "",
          p.owner,
          p.department,
          p.category ?? "Production",
          p.description ?? "",
          p.tvProgram ?? "",
          p.version ?? "V1",
          p.validity ?? "One Month",
          p.country ?? "Afghanistan",
          p.city ?? "Kabul",
          p.start,
          p.end,
          p.status,
          p.approvalStatus ?? "Approved",
          p.progress,
          p.currency ?? "USD",
          p.exchangeRate ?? 70,
          p.discountPercent ?? 0,
          p.additionalFees ?? 0,
          p.taxPercent ?? 0,
          p.resourceCosts ?? 0,
          p.sellingAmount ?? p.budget,
          p.discount ?? 0,
          p.tax ?? 0,
          p.budget,
          p.quotationId ?? null,
          p.paymentTerms ?? "30 days",
          JSON.stringify(p.revisionComments ?? []),
          JSON.stringify(p.submissionHistory ?? []),
          p.owner,
          p.createdAt ? `${p.createdAt}T09:00:00Z` : nowIso(),
        ],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function listClients(): Promise<{ source: "postgres" | "workspace-store"; data: Client[] }> {
  if (!isPostgresConfigured()) {
    return { source: "workspace-store", data: getClientsMemoryStore() };
  }
  try {
    const rows = await query<any>(
      "SELECT * FROM clients WHERE deleted_at IS NULL ORDER BY created_at DESC, name ASC",
    );
    if (rows.length === 0) {
      return { source: "postgres", data: getClientsMemoryStore() };
    }
    return {
      source: "postgres",
      data: rows.map((r) => ({
        id: r.client_code || r.id,
        name: r.name,
        contactPerson: r.contact_person ?? "",
        phone: r.phone ?? "",
        email: r.email ?? "",
        address: r.address ?? "",
        type: r.client_type ?? "Company",
        notes: r.notes ?? "",
        createdAt: String(r.created_at ?? "").slice(0, 10),
        managedBy: r.managed_by ?? undefined,
      })),
    };
  } catch (err) {
    if (isConnectionFailure(err)) pgUnavailable = true;
    return { source: "workspace-store", data: getClientsMemoryStore() };
  }
}

export async function saveClientRecord(clientInput: Client): Promise<Client> {
  const store = getClientsMemoryStore();
  const duplicate = store.some(
    (c) =>
      c.id !== clientInput.id &&
      (c.name.trim().toLowerCase() === clientInput.name.trim().toLowerCase() ||
        (clientInput.email &&
          c.email.trim().toLowerCase() === clientInput.email.trim().toLowerCase())),
  );
  if (duplicate) {
    throw new ProjectDomainError(409, "CLIENT_DUPLICATE", "A client with this name or email already exists.");
  }

  const nextId =
    clientInput.id ||
    `CLT-${new Date().getFullYear()}-${String(
      store.reduce((max, c) => {
        const m = c.id.match(/(\d+)$/);
        return Math.max(max, m ? Number(m[1]) : 0);
      }, 0) + 1,
    ).padStart(4, "0")}`;

  const saved: Client = {
    ...clientInput,
    id: nextId,
    createdAt: clientInput.createdAt || todayIso(),
  };

  const exists = store.some((c) => c.id === saved.id);
  globalForProjects.__cmcsClientsStore = exists
    ? store.map((c) => (c.id === saved.id ? saved : c))
    : [saved, ...store];

  if (isPostgresConfigured()) {
    try {
      await query(
        `INSERT INTO clients (id, client_code, name, client_type, contact_person, phone, email, address, notes, managed_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (client_code) DO UPDATE SET
           name = EXCLUDED.name,
           client_type = EXCLUDED.client_type,
           contact_person = EXCLUDED.contact_person,
           phone = EXCLUDED.phone,
           email = EXCLUDED.email,
           address = EXCLUDED.address,
           notes = EXCLUDED.notes,
           managed_by = EXCLUDED.managed_by`,
        [
          randomUUID(),
          saved.id,
          saved.name,
          saved.type,
          saved.contactPerson,
          saved.phone,
          saved.email,
          saved.address,
          saved.notes,
          saved.managedBy ?? "Wali Khan",
        ],
      );
    } catch (err) {
      if (isConnectionFailure(err)) pgUnavailable = true;
    }
  }

  return saved;
}

export async function buildLiveResourceCatalog(): Promise<CatalogResourceOption[]> {
  const [crewWs, equipWs, srvWs] = await Promise.all([
    getCrewWorkspace(),
    getEquipmentWorkspace(),
    getServicesWorkspace(),
  ]);

  const options: CatalogResourceOption[] = [];

  // 1. Internal Employees (from CMCS user/employee roster)
  for (const emp of Object.values(users)) {
    options.push({
      resourceType: "Staff",
      resourceSource: "InternalEmployee",
      resourceId: emp.employeeId,
      code: emp.employeeId,
      name: emp.name,
      assignedFunction: `${emp.role} (${emp.department})`,
      subtitle: `Internal Employee · ${emp.department} · ${emp.role}`,
      capacityQty: 1,
      statusLabel: "Active",
      isSelectable: true,
      defaultUnit: "Per Day",
      defaultCurrency: "USD",
      defaultCostRate: 95,
      defaultSellingRate: 160,
    });
  }

  // 2. Freelancers & External Crew (from Resources -> Staff)
  for (const member of crewWs.data.staff) {
    const isSelectable =
      member.recordStatus === "Active" && member.availabilityStatus === "Available";
    options.push({
      resourceType: "Staff",
      resourceSource: "CrewStaff",
      resourceId: member.id,
      code: member.staffCode,
      name: member.fullName,
      assignedFunction: member.designation,
      subtitle: `${member.staffType} · ${member.designation}${member.city ? ` · ${member.city}` : ""}`,
      capacityQty: 1,
      statusLabel:
        member.recordStatus !== "Active" ? "Inactive" : member.availabilityStatus,
      isSelectable,
      defaultUnit: "Per Day",
      defaultCurrency: "AFN",
      defaultCostRate: 5000,
      defaultSellingRate: 7500,
    });
  }

  // 3. Internal Equipment Inventory
  for (const eq of equipWs.data.internalEquipment) {
    const blocked = eq.status === "Under Maintenance" || eq.status === "Lost";
    options.push({
      resourceType: "Equipment",
      resourceSource: "InternalEquipment",
      resourceId: eq.id,
      code: eq.code,
      name: eq.name,
      assignedFunction: eq.category ?? eq.functions?.[0] ?? "Production Equipment",
      subtitle: `Internal Inventory · ${eq.category ?? "Fleet"} · Stock ${eq.quantity} (${eq.brand} ${eq.model})`,
      capacityQty: eq.quantity,
      statusLabel: blocked ? eq.status : `${eq.quantity} in fleet`,
      isSelectable: !blocked,
      defaultUnit: "Per Day",
      defaultCurrency: eq.currency === "AFN" ? "AFN" : "USD",
      defaultCostRate: Math.max(35, Math.round((eq.initialValue || 1500) * 0.015)),
      defaultSellingRate: Math.max(65, Math.round((eq.initialValue || 1500) * 0.025)),
    });
  }

  // 4. Equipment Kits / Rate Card Bundles
  for (const kit of equipWs.data.kits) {
    options.push({
      resourceType: "Equipment",
      resourceSource: "EquipmentKit",
      resourceId: kit.id,
      code: kit.code,
      name: kit.name,
      assignedFunction: kit.category || "Package Kit",
      subtitle: `Inventory Bundle (${kit.items.length} assets) · ${kit.category}`,
      capacityQty: 1,
      statusLabel: kit.isActive ? "Active Kit" : "Inactive",
      isSelectable: kit.isActive,
      defaultUnit: "Per Day",
      defaultCurrency: "USD",
      defaultCostRate: 180,
      defaultSellingRate: 300,
    });
  }

  // 5. External Supplier Rental Catalog
  const supplierById = new Map(equipWs.data.suppliers.map((s) => [s.id, s]));
  for (const cat of equipWs.data.supplierCatalog) {
    const supplier = supplierById.get(cat.supplierId);
    const active = cat.isActive && (!supplier || supplier.status === "Active");
    options.push({
      resourceType: "Equipment",
      resourceSource: "SupplierCatalog",
      resourceId: cat.id,
      code: supplier?.code ?? "EXT",
      name: cat.name,
      assignedFunction: cat.category ?? "External Rental",
      subtitle: `Supplier Rental · ${supplier?.name ?? "External"} · ${cat.brandModel}`,
      supplierId: cat.supplierId,
      supplierName: supplier?.name ?? "External Supplier",
      capacityQty: cat.availableQuantity,
      statusLabel: active ? `${cat.availableQuantity} rentable` : "Inactive",
      isSelectable: active,
      defaultUnit: "Per Day",
      defaultCurrency: cat.currency === "AFN" ? "AFN" : "USD",
      defaultCostRate: cat.dailyRate,
      defaultSellingRate: round2(cat.dailyRate * 1.35),
    });
  }

  // 6. Chinar Services Catalog
  for (const srv of srvWs.data.services) {
    const cap = getServiceCapacity(srv);
    options.push({
      resourceType: "Services",
      resourceSource: "ChinarService",
      resourceId: srv.id,
      code: srv.code,
      name: srv.name,
      assignedFunction: srv.serviceLine,
      subtitle: `Chinar Services · ${srv.serviceLine} · ${srv.unitType} · Cap ${cap}`,
      capacityQty: cap,
      statusLabel: srv.status,
      isSelectable: srv.status !== "Inactive",
      defaultUnit: srv.unitType,
      defaultCurrency: srv.currency,
      defaultCostRate: round2(srv.standardRate * 0.6),
      defaultSellingRate: srv.standardRate,
    });
  }

  return options;
}

export async function listProjectsWorkspace(): Promise<{
  source: "postgres" | "workspace-store";
  data: ProjectsWorkspaceState;
}> {
  if (!isPostgresConfigured()) {
    const store = getProjectsMemoryStore();
    return { source: "workspace-store", data: store };
  }

  try {
    await ensureProjectsPostgresSeeded();
    const [projRows, allocRows, docRows, actRows] = await Promise.all([
      query<any>("SELECT * FROM projects ORDER BY created_at DESC, id DESC"),
      query<any>("SELECT * FROM project_resource_allocations ORDER BY created_at ASC"),
      query<any>("SELECT * FROM project_documents ORDER BY uploaded_at DESC"),
      query<any>("SELECT * FROM project_activity_logs ORDER BY created_at DESC LIMIT 300"),
    ]);

    const allocations = allocRows.map(mapAllocationRow);
    const projects = projRows.map((row) => {
      const p = mapProjectRow(row);
      const pAllocs = allocations.filter(
        (a) => a.projectId === p.id && a.bookingStatus !== "Released" && a.bookingStatus !== "Cancelled",
      );
      if (pAllocs.length > 0) {
        p.assignedEmployees = pAllocs
          .filter((a) => a.resourceType === "Staff")
          .map((a) => a.resourceLabel);
        p.selectedEquipment = pAllocs
          .filter((a) => a.resourceType === "Equipment")
          .map((a) => a.resourceLabel);
        p.services = pAllocs
          .filter((a) => a.resourceType === "Services")
          .map((a) => a.resourceLabel);
      }
      return p;
    });

    return {
      source: "postgres",
      data: {
        projects,
        allocations,
        documents: docRows.map((d) => ({
          id: d.id,
          projectId: d.project_id,
          title: d.title,
          documentType: d.document_type,
          fileRef: d.file_ref,
          uploadedBy: d.uploaded_by,
          uploadedAt: String(d.uploaded_at ?? "").slice(0, 10),
        })),
        activityLogs: actRows.map((a) => ({
          id: a.id,
          projectId: a.project_id,
          action: a.action,
          summary: a.summary,
          actorName: a.actor_name,
          actorRole: a.actor_role,
          createdAt: String(a.created_at ?? "").slice(0, 16).replace("T", " "),
        })),
        updatedAt: nowIso(),
      },
    };
  } catch (err) {
    if (isConnectionFailure(err)) pgUnavailable = true;
    return { source: "workspace-store", data: getProjectsMemoryStore() };
  }
}

export async function getProjectBundle(projectId: string): Promise<ProjectRecordBundle | null> {
  const ws = await listProjectsWorkspace();
  const project = ws.data.projects.find((p) => p.id === projectId);
  if (!project) return null;
  return {
    project,
    allocations: ws.data.allocations.filter((a) => a.projectId === projectId),
    documents: ws.data.documents.filter((d) => d.projectId === projectId),
    activityLogs: ws.data.activityLogs.filter((l) => l.projectId === projectId),
  };
}

/**
 * Synchronizes provisional / confirmed / released booking holds into Crew, Equipment, and Services
 * WITHOUT creating duplicate financial ledgers (invoices, expenses, external rentals, payments).
 */
async function syncLinkedResourceHoldsMemory(params: {
  project: Project;
  allocations: ProjectResourceAllocation[];
  targetBookingStatus: ProjectBookingStatus;
  actorName: string;
}) {
  const { project, allocations, targetBookingStatus, actorName } = params;
  const crewStore = getCrewMemoryStore();
  const equipStore = getEquipmentMemoryStore();
  const srvStore = getServicesMemoryStore();
  const today = todayIso();

  const shouldHold =
    targetBookingStatus === "Provisional" || targetBookingStatus === "Confirmed";
  const shouldRelease =
    targetBookingStatus === "Draft" ||
    targetBookingStatus === "Released" ||
    targetBookingStatus === "Cancelled";

  const holdLabel =
    targetBookingStatus === "Confirmed" ? "Confirmed project booking" : "Provisional hold (under review)";

  // First release any previously linked holds for this project that are no longer in allocations
  const activeAllocIds = new Set(allocations.map((a) => a.id));
  const existingForProj = getProjectsMemoryStore().allocations.filter(
    (a) => a.projectId === project.id,
  );
  for (const oldAlloc of existingForProj) {
    if (!activeAllocIds.has(oldAlloc.id) || shouldRelease) {
      if (oldAlloc.linkedCrewAllocationId) {
        crewStore.allocations = crewStore.allocations.map((ca) =>
          ca.id === oldAlloc.linkedCrewAllocationId
            ? { ...ca, allocationStatus: "Cancelled", updatedAt: today }
            : ca,
        );
      }
      if (oldAlloc.linkedEquipmentBookingId) {
        equipStore.bookings = equipStore.bookings.map((eb) =>
          eb.id === oldAlloc.linkedEquipmentBookingId
            ? { ...eb, status: "Cancelled" }
            : eb,
        );
      }
      if (oldAlloc.linkedServiceAllocationId) {
        srvStore.allocations = srvStore.allocations.map((sa) =>
          sa.id === oldAlloc.linkedServiceAllocationId
            ? { ...sa, status: "Cancelled" }
            : sa,
        );
      }
    }
  }

  if (shouldRelease) {
    for (const alloc of allocations) {
      alloc.bookingStatus = targetBookingStatus;
    }
    return;
  }

  if (!shouldHold) return;

  for (const alloc of allocations) {
    alloc.bookingStatus = targetBookingStatus;
    const startDate = alloc.startDateTime.slice(0, 10) || project.start;
    const endDate = alloc.endDateTime.slice(0, 10) || startDate;

    // 1. CrewStaff hold -> project_crew_allocations (Assigned)
    if (alloc.resourceType === "Staff" && alloc.resourceSource === "CrewStaff") {
      const staffMember = crewStore.staff.find((s) => s.id === alloc.resourceId);
      if (staffMember) {
        const existingIdx = alloc.linkedCrewAllocationId
          ? crewStore.allocations.findIndex((c) => c.id === alloc.linkedCrewAllocationId)
          : -1;
        const unitLabel: "Daily Rate" | "Hourly Rate" | "Fixed Project Fee" =
          alloc.unitType === "Per Hour"
            ? "Hourly Rate"
            : alloc.unitType === "Per Day"
              ? "Daily Rate"
              : "Fixed Project Fee";
        const curr: "AFN" | "USD" = alloc.originalCurrency === "USD" ? "USD" : "AFN";
        const totals = computeAllocationLineTotals(
          alloc,
          curr,
          project.exchangeRate ?? 70,
        );
        if (existingIdx >= 0) {
          crewStore.allocations[existingIdx] = {
            ...crewStore.allocations[existingIdx],
            responsibility: alloc.assignedFunction || staffMember.designation,
            startDate,
            endDate,
            paymentModel: unitLabel,
            currency: curr,
            units: totals.multiplier,
            agreedRate: alloc.costRate,
            estimatedTotalFee: totals.lineCostOriginal,
            allocationStatus: "Assigned",
            projectStatus: project.status,
            notes: `${holdLabel} · ${project.id}`,
            updatedAt: today,
          };
        } else {
          const crewId = `alc-${randomUUID()}`;
          const code = deriveCrewSeq(
            crewStore.allocations.map((c) => c.allocationCode),
            "CRW-",
          );
          crewStore.allocations.unshift({
            id: crewId,
            allocationCode: code,
            staffId: staffMember.id,
            staffCode: staffMember.staffCode,
            staffName: staffMember.fullName,
            staffType: staffMember.staffType,
            staffDesignation: staffMember.designation,
            projectId: project.id,
            projectName: project.name,
            projectStatus: project.status,
            responsibility: alloc.assignedFunction || staffMember.designation,
            startDate,
            endDate,
            paymentModel: unitLabel,
            currency: curr,
            units: totals.multiplier,
            agreedRate: alloc.costRate,
            estimatedTotalFee: totals.lineCostOriginal,
            milestones: [],
            allocationStatus: "Assigned",
            notes: `${holdLabel} · ${project.id}`,
            createdBy: actorName,
            createdAt: today,
            updatedAt: today,
          });
          alloc.linkedCrewAllocationId = crewId;
        }
      }
    }

    // 2. Internal Equipment or Kit hold -> equipment_bookings (Booked)
    if (
      alloc.resourceType === "Equipment" &&
      (alloc.resourceSource === "InternalEquipment" || alloc.resourceSource === "EquipmentKit")
    ) {
      const existingIdx = alloc.linkedEquipmentBookingId
        ? equipStore.bookings.findIndex((b) => b.id === alloc.linkedEquipmentBookingId)
        : -1;
      const bkgType = alloc.resourceSource === "EquipmentKit" ? "Kit" : "Internal";
      if (existingIdx >= 0) {
        equipStore.bookings[existingIdx] = {
          ...equipStore.bookings[existingIdx],
          projectName: project.name,
          quantity: Math.max(1, Math.round(alloc.quantity)),
          collectionDate: startDate,
          usageStartDate: startDate,
          usageEndDate: endDate,
          returnDate: endDate,
          status: "Booked",
          notes: `${holdLabel} · ${project.id}`,
        };
      } else {
        const bkgId = `BKG-${randomUUID().slice(0, 8).toUpperCase()}`;
        const code = deriveEqpSeq(
          "BKG-",
          equipStore.bookings.map((b) => b.code),
        );
        equipStore.bookings.unshift({
          id: bkgId,
          code,
          projectId: project.id,
          projectName: project.name,
          allocationType: bkgType,
          internalEquipmentId:
            alloc.resourceSource === "InternalEquipment" ? alloc.resourceId : undefined,
          kitId: alloc.resourceSource === "EquipmentKit" ? alloc.resourceId : undefined,
          itemLabel: alloc.resourceLabel,
          quantity: Math.max(1, Math.round(alloc.quantity)),
          bookingDate: today,
          collectionDate: startDate,
          usageStartDate: startDate,
          usageEndDate: endDate,
          returnDate: endDate,
          status: "Booked",
          notes: `${holdLabel} · ${project.id}`,
          createdBy: actorName,
          createdAt: today,
        });
        alloc.linkedEquipmentBookingId = bkgId;
      }
    }

    // 3. Chinar Service hold -> chinar_service_allocations (Scheduled)
    if (alloc.resourceType === "Services" && alloc.resourceSource === "ChinarService") {
      const srv = srvStore.services.find((s) => s.id === alloc.resourceId);
      if (srv) {
        const existingIdx = alloc.linkedServiceAllocationId
          ? srvStore.allocations.findIndex((s) => s.id === alloc.linkedServiceAllocationId)
          : -1;
        const unitLabel = srv.unitType;
        const totals = computeAllocationLineTotals(
          alloc,
          alloc.originalCurrency,
          project.exchangeRate ?? 70,
        );
        if (existingIdx >= 0) {
          srvStore.allocations[existingIdx] = {
            ...srvStore.allocations[existingIdx],
            projectName: project.name,
            quantity: alloc.quantity,
            unitRate: alloc.sellingRate,
            totalAmount: totals.lineSellingOriginal,
            startDate,
            endDate,
            status: "Scheduled",
            notes: `${holdLabel} · ${project.id}`,
          };
        } else {
          const saId = `SRA-${randomUUID().slice(0, 8).toUpperCase()}`;
          const code = deriveEqpSeq(
            "SRA-",
            srvStore.allocations.map((s) => s.code),
          );
          srvStore.allocations.unshift({
            id: saId,
            code,
            serviceId: srv.id,
            serviceName: srv.name,
            projectId: project.id,
            projectName: project.name,
            quantity: alloc.quantity,
            unitType: unitLabel,
            unitRate: alloc.sellingRate,
            currency: alloc.originalCurrency,
            totalAmount: totals.lineSellingOriginal,
            startDate,
            endDate,
            assignedLead: alloc.assignedFunction || project.owner,
            status: "Scheduled",
            notes: `${holdLabel} · ${project.id}`,
            createdAt: today,
          });
          alloc.linkedServiceAllocationId = saId;
        }
      }
    }
  }
}

export interface UpsertProjectAllocationInput {
  id?: string;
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
  exchangeRate?: number;
  discountPercent?: number;
  taxPercent?: number;
  notes?: string;
  linkedCrewAllocationId?: string;
  linkedEquipmentBookingId?: string;
  linkedServiceAllocationId?: string;
}

export interface UpsertProjectInput {
  id?: string;
  name: string;
  clientId?: string;
  client: string;
  clientContactPerson?: string;
  clientPhone?: string;
  clientEmail?: string;
  clientAddress?: string;
  owner: string;
  department?: string;
  category?: string;
  description?: string;
  tvProgram?: string;
  version?: string;
  validity?: string;
  country?: string;
  city?: string;
  start: string;
  end: string;
  status?: Status;
  currency: ProjectCurrency;
  exchangeRate: number;
  discountPercent: number;
  additionalFees: number;
  taxPercent: number;
  additionalCopyrightsCost?: number;
  additionalCopyrightsSelling?: number;
  additionalSuppliesCost?: number;
  additionalSuppliesSelling?: number;
  paymentTerms?: string;
  internalNotes?: string;
  financialNotes?: string;
  specialInstructions?: string;
  restDays?: number;
  internalEquipmentRestPercent?: number;
  externalEquipmentRestPercent?: number;
  internalEmployeesRestPercent?: number;
  externalStaffRestPercent?: number;
  logisticsCosts?: FlexibleCostItem[];
  additionalCosts?: FlexibleCostItem[];
  quotationId?: string;
  mode: "save_draft" | "submit" | "update";
  allocations: UpsertProjectAllocationInput[];
}

export async function checkAvailabilityForDraft(input: {
  projectId: string;
  allocations: UpsertProjectAllocationInput[];
  currency: ProjectCurrency;
  exchangeRate: number;
}): Promise<{ valid: boolean; conflicts: ResourceConflictItem[]; warnings: string[] }> {
  const [projectsWs, crewWs, equipWs, srvWs] = await Promise.all([
    listProjectsWorkspace(),
    getCrewWorkspace(),
    getEquipmentWorkspace(),
    getServicesWorkspace(),
  ]);

  const normalized: ProjectResourceAllocation[] = input.allocations.map((a, idx) => {
    const totals = computeAllocationLineTotals(
      {
        unitType: a.unitType,
        startDateTime: a.startDateTime,
        endDateTime: a.endDateTime,
        quantity: a.quantity,
        costRate: a.costRate,
        sellingRate: a.sellingRate,
        originalCurrency: a.originalCurrency,
        exchangeRate: a.exchangeRate ?? input.exchangeRate,
        discountPercent: a.discountPercent ?? 0,
        taxPercent: a.taxPercent ?? 0,
      },
      input.currency,
      input.exchangeRate,
    );
    return {
      id: a.id || `chk-${idx}`,
      allocationCode: `CHK-${idx + 1}`,
      projectId: input.projectId,
      resourceType: a.resourceType,
      resourceSource: a.resourceSource,
      resourceId: a.resourceId,
      resourceLabel: a.resourceLabel,
      supplierId: a.supplierId,
      supplierName: a.supplierName,
      assignedFunction: a.assignedFunction,
      quantity: a.quantity,
      unitType: a.unitType,
      startDateTime: a.startDateTime,
      endDateTime: a.endDateTime,
      originalCurrency: a.originalCurrency,
      costRate: a.costRate,
      sellingRate: a.sellingRate,
      exchangeRate: a.exchangeRate ?? input.exchangeRate,
      discountPercent: a.discountPercent ?? 0,
      taxPercent: a.taxPercent ?? 0,
      totalCost: totals.lineCostProject,
      totalSelling: totals.lineSellingProject,
      bookingStatus: "Draft",
      linkedCrewAllocationId: a.linkedCrewAllocationId,
      linkedEquipmentBookingId: a.linkedEquipmentBookingId,
      linkedServiceAllocationId: a.linkedServiceAllocationId,
      notes: a.notes ?? "",
      createdAt: todayIso(),
      updatedAt: todayIso(),
    };
  });

  return validateProjectAllocations({
    projectId: input.projectId,
    allocations: normalized,
    existingProjectAllocations: projectsWs.data.allocations,
    crewStaff: crewWs.data.staff,
    crewAllocations: crewWs.data.allocations,
    internalEmployees: Object.values(users).map((u) => ({
      employeeId: u.employeeId,
      name: u.name,
      role: u.role,
      department: u.department,
      accountStatus: "Active",
    })),
    internalEquipment: equipWs.data.internalEquipment,
    kits: equipWs.data.kits,
    equipmentBookings: equipWs.data.bookings,
    equipmentMaintenance: equipWs.data.maintenanceLogs,
    suppliers: equipWs.data.suppliers,
    supplierCatalog: equipWs.data.supplierCatalog,
    externalRentals: equipWs.data.externalRentals,
    services: srvWs.data.services,
    serviceAllocations: srvWs.data.allocations,
  });
}

export async function upsertProjectWithAllocations(
  input: UpsertProjectInput,
  actor: { name: string; role: string },
): Promise<ProjectRecordBundle> {
  return withProjectLock(async () => {
    const store = getProjectsMemoryStore();
    const crewWs = await getCrewWorkspace();
    const equipWs = await getEquipmentWorkspace();
    const srvWs = await getServicesWorkspace();
    const clients = getClientsMemoryStore();

    const today = todayIso();
    const projectId =
      input.id?.trim() ||
      `PRJ-${new Date().getFullYear()}-${String(
        store.projects.reduce((max, p) => {
          const m = p.id.match(/(\d+)$/);
          return Math.max(max, m ? Number(m[1]) : 0);
        }, 0) + 1,
      ).padStart(4, "0")}`;

    const existingProject = store.projects.find((p) => p.id === projectId);
    const matchedClient = clients.find(
      (c) =>
        (input.clientId && c.id === input.clientId) ||
        c.name.toLowerCase() === input.client.toLowerCase(),
    );

    const existingAllocsForProj = store.allocations.filter((a) => a.projectId === projectId);
    let nextCodeCounter =
      store.allocations.reduce((max, a) => {
        const m = a.allocationCode.match(/(\d+)$/);
        return Math.max(max, m ? Number(m[1]) : 0);
      }, 0) + 1;

    const targetApprovalStatus: ProjectApprovalStatus =
      input.mode === "save_draft"
        ? "Draft"
        : input.mode === "submit"
          ? "Under Review"
          : existingProject?.approvalStatus ?? "Draft";

    const targetBookingStatus: ProjectBookingStatus =
      targetApprovalStatus === "Draft"
        ? "Draft"
        : targetApprovalStatus === "Approved"
          ? "Confirmed"
          : targetApprovalStatus === "Rejected"
            ? "Released"
            : "Provisional";

    const normalizedAllocs: ProjectResourceAllocation[] = input.allocations.map((raw) => {
      const existingLine = raw.id
        ? existingAllocsForProj.find((a) => a.id === raw.id)
        : undefined;
      const totals = computeAllocationLineTotals(
        {
          unitType: raw.unitType,
          startDateTime: raw.startDateTime,
          endDateTime: raw.endDateTime,
          quantity: raw.quantity,
          costRate: raw.costRate,
          sellingRate: raw.sellingRate,
          originalCurrency: raw.originalCurrency,
          exchangeRate: raw.exchangeRate ?? input.exchangeRate,
          discountPercent: raw.discountPercent ?? 0,
          taxPercent: raw.taxPercent ?? input.taxPercent,
        },
        input.currency,
        input.exchangeRate,
      );
      const code = existingLine?.allocationCode || `PRA-${String(nextCodeCounter++).padStart(4, "0")}`;
      return {
        id: existingLine?.id ?? raw.id ?? `pra-${randomUUID()}`,
        allocationCode: code,
        projectId,
        resourceType: raw.resourceType,
        resourceSource: raw.resourceSource,
        resourceId: raw.resourceId,
        resourceLabel: raw.resourceLabel,
        supplierId: raw.supplierId,
        supplierName: raw.supplierName,
        assignedFunction: raw.assignedFunction.trim(),
        quantity: Math.max(0.5, Number(raw.quantity) || 1),
        unitType: raw.unitType,
        startDateTime: raw.startDateTime,
        endDateTime: raw.endDateTime,
        originalCurrency: raw.originalCurrency,
        costRate: round2(raw.costRate),
        sellingRate: round2(raw.sellingRate),
        exchangeRate: raw.exchangeRate ?? input.exchangeRate,
        discountPercent: round2(raw.discountPercent ?? 0),
        taxPercent: round2(raw.taxPercent ?? input.taxPercent),
        totalCost: totals.lineCostProject,
        totalSelling: totals.lineSellingProject,
        bookingStatus: targetBookingStatus,
        linkedCrewAllocationId: raw.linkedCrewAllocationId ?? existingLine?.linkedCrewAllocationId,
        linkedEquipmentBookingId:
          raw.linkedEquipmentBookingId ?? existingLine?.linkedEquipmentBookingId,
        linkedServiceAllocationId:
          raw.linkedServiceAllocationId ?? existingLine?.linkedServiceAllocationId,
        notes: raw.notes?.trim() ?? "",
        createdAt: existingLine?.createdAt ?? today,
        updatedAt: today,
      };
    });

    // Enforce server-side availability & capacity checks whenever moving beyond Draft
    if (targetBookingStatus === "Provisional" || targetBookingStatus === "Confirmed") {
      const check = validateProjectAllocations({
        projectId,
        allocations: normalizedAllocs,
        existingProjectAllocations: store.allocations,
        crewStaff: crewWs.data.staff,
        crewAllocations: crewWs.data.allocations,
        internalEmployees: Object.values(users).map((u) => ({
          employeeId: u.employeeId,
          name: u.name,
          role: u.role,
          department: u.department,
          accountStatus: "Active",
        })),
        internalEquipment: equipWs.data.internalEquipment,
        kits: equipWs.data.kits,
        equipmentBookings: equipWs.data.bookings,
        equipmentMaintenance: equipWs.data.maintenanceLogs,
        suppliers: equipWs.data.suppliers,
        supplierCatalog: equipWs.data.supplierCatalog,
        externalRentals: equipWs.data.externalRentals,
        services: srvWs.data.services,
        serviceAllocations: srvWs.data.allocations,
      });

      if (!check.valid) {
        throw new ProjectDomainError(
          409,
          "RESOURCE_CONFLICT",
          check.conflicts[0]?.reason || "One or more allocated resources are unavailable or overbooked.",
          { conflicts: check.conflicts, warnings: check.warnings },
        );
      }
    }

    const fin = calculateProjectFinancials({
      allocations: normalizedAllocs,
      currency: input.currency,
      exchangeRate: input.exchangeRate,
      discountPercent: input.discountPercent,
      additionalFees: input.additionalFees,
      taxPercent: input.taxPercent,
      additionalCopyrightsCost: input.additionalCopyrightsCost ?? 0,
      additionalCopyrightsSelling: input.additionalCopyrightsSelling ?? 0,
      additionalSuppliesCost: input.additionalSuppliesCost ?? 0,
      additionalSuppliesSelling: input.additionalSuppliesSelling ?? 0,
      restPeriod: {
        restDays: input.restDays ?? 0,
        internalEquipmentRestPercent: input.internalEquipmentRestPercent ?? 0,
        externalEquipmentRestPercent: input.externalEquipmentRestPercent ?? 0,
        internalEmployeesRestPercent: input.internalEmployeesRestPercent ?? 0,
        externalStaffRestPercent: input.externalStaffRestPercent ?? 0,
      },
      logisticsCosts: input.logisticsCosts ?? [],
      additionalCosts: input.additionalCosts ?? [],
    });

    const executionStatus: Status =
      targetApprovalStatus === "Rejected"
        ? "Rejected"
        : input.status ?? existingProject?.status ?? "Upcoming";
    const progressStatus: ProjectProgressStatus =
      executionStatus === "Rejected" ? "Upcoming" : (executionStatus as ProjectProgressStatus);

    const savedProject: Project = {
      id: projectId,
      name: input.name.trim(),
      clientId: matchedClient?.id ?? input.clientId,
      client: matchedClient?.name ?? input.client.trim(),
      clientContactPerson:
        input.clientContactPerson ?? matchedClient?.contactPerson ?? "",
      clientPhone: input.clientPhone ?? matchedClient?.phone ?? "",
      clientEmail: input.clientEmail ?? matchedClient?.email ?? "",
      clientAddress: input.clientAddress ?? matchedClient?.address ?? "",
      owner: input.owner.trim(),
      start: input.start,
      end: input.end,
      progress: existingProject?.progress ?? 0,
      status: executionStatus,
      department: input.department ?? existingProject?.department ?? "Production",
      category: input.category ?? existingProject?.category ?? "Production",
      description:
        input.description?.trim() ||
        input.tvProgram?.trim() ||
        existingProject?.description ||
        `Production for ${matchedClient?.name ?? input.client}`,
      tvProgram: input.tvProgram ?? existingProject?.tvProgram ?? "",
      version: input.version ?? existingProject?.version ?? "V1",
      validity: input.validity ?? existingProject?.validity ?? "One Month",
      country: input.country ?? existingProject?.country ?? "Afghanistan",
      city: input.city ?? existingProject?.city ?? "Kabul",
      approvalStatus: targetApprovalStatus,
      progressStatus,
      createdAt: existingProject?.createdAt ?? today,
      currency: input.currency,
      exchangeRate: input.exchangeRate,
      discountPercent: fin.discountPercent,
      additionalFees: fin.additionalFees,
      taxPercent: fin.taxPercent,
      additionalCopyrightsCost: fin.copyrightsCost,
      additionalCopyrightsSelling: fin.copyrightsSelling,
      additionalSuppliesCost: fin.suppliesCost,
      additionalSuppliesSelling: fin.suppliesSelling,
      resourceCosts: fin.totalCost,
      sellingAmount: fin.grossSelling,
      discount: fin.discountAmount,
      tax: fin.taxAmount,
      budget: fin.quotedTotal,
      paymentTerms: input.paymentTerms ?? existingProject?.paymentTerms ?? "30 days",
      internalNotes: input.internalNotes ?? existingProject?.internalNotes ?? "",
      financialNotes: input.financialNotes ?? existingProject?.financialNotes ?? "",
      specialInstructions:
        input.specialInstructions ?? existingProject?.specialInstructions ?? "",
      restDays: fin.restPeriod.restDays,
      internalEquipmentRestPercent: fin.restPeriod.sections.internalEquipment.restPercent,
      externalEquipmentRestPercent: fin.restPeriod.sections.externalEquipment.restPercent,
      internalEmployeesRestPercent: fin.restPeriod.sections.internalEmployees.restPercent,
      externalStaffRestPercent: fin.restPeriod.sections.externalStaff.restPercent,
      originalResourceSellingAmount: fin.originalResourceSelling,
      restDeductionAmount: fin.restDeductionAmount,
      netResourceSellingAmount: fin.netResourceSelling,
      logisticsCosts: fin.logisticsCosts,
      logisticsCostSubtotal: fin.logisticsCostSubtotal,
      additionalCosts: fin.additionalCosts,
      additionalCostSubtotal: fin.additionalCostSubtotal,
      quotationId:
        input.quotationId ??
        existingProject?.quotationId ??
        `QTN-${projectId.replace("PRJ-", "")}`,
      assignedEmployees: normalizedAllocs
        .filter((a) => a.resourceType === "Staff")
        .map((a) => a.resourceLabel),
      selectedEquipment: normalizedAllocs
        .filter((a) => a.resourceType === "Equipment")
        .map((a) => a.resourceLabel),
      services: normalizedAllocs
        .filter((a) => a.resourceType === "Services")
        .map((a) => a.resourceLabel),
      revisionComments: existingProject?.revisionComments ?? [],
      submissionHistory:
        input.mode === "submit"
          ? [
              ...(existingProject?.submissionHistory ?? []),
              { date: today, status: "Under Review", actor: actor.name },
            ]
          : existingProject?.submissionHistory ?? [],
    };

    // Sync provisional/confirmed/released holds across Crew, Equipment & Services
    await syncLinkedResourceHoldsMemory({
      project: savedProject,
      allocations: normalizedAllocs,
      targetBookingStatus,
      actorName: actor.name,
    });

    // Sync Supplier & Crew Payable Commitments ONLY when project is Approved (idempotent)
    try {
      await syncPayableCommitmentsForProject({
        project: savedProject,
        allocations: normalizedAllocs,
        actor,
      });
    } catch (err) {
      if (err instanceof FinancePayablesError) {
        throw new ProjectDomainError(err.status, err.code, err.message, err.details);
      }
      throw err;
    }

    // Save in memory store
    store.projects = existingProject
      ? store.projects.map((p) => (p.id === projectId ? savedProject : p))
      : [savedProject, ...store.projects];
    store.allocations = [
      ...normalizedAllocs,
      ...store.allocations.filter((a) => a.projectId !== projectId),
    ];

    const actionLabel =
      input.mode === "save_draft"
        ? "Saved Draft"
        : input.mode === "submit"
          ? "Submitted for Approval"
          : "Updated Project";
    const summaryText =
      input.mode === "save_draft"
        ? `Saved draft ${projectId} (${normalizedAllocs.length} planned resource line(s), no capacity locked).`
        : input.mode === "submit"
          ? `Submitted ${projectId} for CEO review with ${normalizedAllocs.length} provisional hold(s) (${savedProject.currency} ${fin.quotedTotal.toLocaleString()}).`
          : `Updated ${projectId} (${targetApprovalStatus}) with ${normalizedAllocs.length} resource allocation(s).`;

    const logEntry: ProjectActivityRecord = {
      id: `pact-${randomUUID()}`,
      projectId,
      action: actionLabel,
      summary: summaryText,
      actorName: actor.name,
      actorRole: actor.role,
      createdAt: `${today} ${new Date().toTimeString().slice(0, 5)}`,
    };
    store.activityLogs.unshift(logEntry);
    store.updatedAt = nowIso();

    // Persist to PostgreSQL inside a transaction if configured
    if (isPostgresConfigured()) {
      await persistProjectTransactionPg(savedProject, normalizedAllocs, logEntry);
      await syncWorkspaceMutationPg(getEquipmentMemoryStore());
      await syncServicesWorkspacePg(getServicesMemoryStore());
    }

    return {
      project: savedProject,
      allocations: normalizedAllocs,
      documents: store.documents.filter((d) => d.projectId === projectId),
      activityLogs: store.activityLogs.filter((l) => l.projectId === projectId),
    };
  });
}

async function persistProjectTransactionPg(
  project: Project,
  allocations: ProjectResourceAllocation[],
  logEntry: ProjectActivityRecord,
) {
  let client: PoolClient | null = null;
  try {
    await ensureProjectsPostgresSeeded();
    client = await db.connect();
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO projects (
         id, project_code, name, client_id, client_name, client_contact_person,
         client_phone, client_email, client_address, owner, department, category,
         description, tv_program, version, validity, country, city, start_date, end_date,
         execution_status, approval_status, progress, currency, exchange_rate,
         discount_percent, additional_fees, tax_percent,
         additional_copyrights_cost, additional_copyrights_selling,
         additional_supplies_cost, additional_supplies_selling,
         payment_terms, internal_notes, financial_notes, special_instructions,
         resource_costs, selling_amount, discount_amount, tax_amount, budget, quotation_id,
         revision_comments, submission_history, created_by,
         rest_days, internal_equipment_rest_percent, external_equipment_rest_percent,
         internal_employees_rest_percent, external_staff_rest_percent,
         original_resource_selling_amount, rest_deduction_amount, net_resource_selling_amount,
         logistics_costs, logistics_cost_subtotal, additional_costs, additional_cost_subtotal
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
         $21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,$41,$42,$43::jsonb,$44::jsonb,$45,
         $46,$47,$48,$49,$50,$51,$52,$53,$54::jsonb,$55,$56::jsonb,$57
       )
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         client_id = EXCLUDED.client_id,
         client_name = EXCLUDED.client_name,
         client_contact_person = EXCLUDED.client_contact_person,
         client_phone = EXCLUDED.client_phone,
         client_email = EXCLUDED.client_email,
         client_address = EXCLUDED.client_address,
         owner = EXCLUDED.owner,
         department = EXCLUDED.department,
         category = EXCLUDED.category,
         description = EXCLUDED.description,
         tv_program = EXCLUDED.tv_program,
         version = EXCLUDED.version,
         validity = EXCLUDED.validity,
         country = EXCLUDED.country,
         city = EXCLUDED.city,
         start_date = EXCLUDED.start_date,
         end_date = EXCLUDED.end_date,
         execution_status = EXCLUDED.execution_status,
         approval_status = EXCLUDED.approval_status,
         progress = EXCLUDED.progress,
         currency = EXCLUDED.currency,
         exchange_rate = EXCLUDED.exchange_rate,
         discount_percent = EXCLUDED.discount_percent,
         additional_fees = EXCLUDED.additional_fees,
         tax_percent = EXCLUDED.tax_percent,
         additional_copyrights_cost = EXCLUDED.additional_copyrights_cost,
         additional_copyrights_selling = EXCLUDED.additional_copyrights_selling,
         additional_supplies_cost = EXCLUDED.additional_supplies_cost,
         additional_supplies_selling = EXCLUDED.additional_supplies_selling,
         payment_terms = EXCLUDED.payment_terms,
         internal_notes = EXCLUDED.internal_notes,
         financial_notes = EXCLUDED.financial_notes,
         special_instructions = EXCLUDED.special_instructions,
         resource_costs = EXCLUDED.resource_costs,
         selling_amount = EXCLUDED.selling_amount,
         discount_amount = EXCLUDED.discount_amount,
         tax_amount = EXCLUDED.tax_amount,
         budget = EXCLUDED.budget,
         quotation_id = EXCLUDED.quotation_id,
         revision_comments = EXCLUDED.revision_comments,
         submission_history = EXCLUDED.submission_history,
         rest_days = EXCLUDED.rest_days,
         internal_equipment_rest_percent = EXCLUDED.internal_equipment_rest_percent,
         external_equipment_rest_percent = EXCLUDED.external_equipment_rest_percent,
         internal_employees_rest_percent = EXCLUDED.internal_employees_rest_percent,
         external_staff_rest_percent = EXCLUDED.external_staff_rest_percent,
         original_resource_selling_amount = EXCLUDED.original_resource_selling_amount,
         rest_deduction_amount = EXCLUDED.rest_deduction_amount,
         net_resource_selling_amount = EXCLUDED.net_resource_selling_amount,
         logistics_costs = EXCLUDED.logistics_costs,
         logistics_cost_subtotal = EXCLUDED.logistics_cost_subtotal,
         additional_costs = EXCLUDED.additional_costs,
         additional_cost_subtotal = EXCLUDED.additional_cost_subtotal,
         updated_at = CURRENT_TIMESTAMP`,
      [
        project.id,
        project.id,
        project.name,
        project.clientId ?? null,
        project.client,
        project.clientContactPerson ?? "",
        project.clientPhone ?? "",
        project.clientEmail ?? "",
        project.clientAddress ?? "",
        project.owner,
        project.department,
        project.category ?? "Production",
        project.description ?? "",
        project.tvProgram ?? "",
        project.version ?? "V1",
        project.validity ?? "One Month",
        project.country ?? "Afghanistan",
        project.city ?? "Kabul",
        project.start,
        project.end,
        project.status,
        project.approvalStatus ?? "Draft",
        project.progress,
        project.currency ?? "USD",
        project.exchangeRate ?? 70,
        project.discountPercent ?? 0,
        project.additionalFees ?? 0,
        project.taxPercent ?? 0,
        project.additionalCopyrightsCost ?? 0,
        project.additionalCopyrightsSelling ?? 0,
        project.additionalSuppliesCost ?? 0,
        project.additionalSuppliesSelling ?? 0,
        project.paymentTerms ?? "30 days",
        project.internalNotes ?? "",
        project.financialNotes ?? "",
        project.specialInstructions ?? "",
        project.resourceCosts ?? 0,
        project.sellingAmount ?? 0,
        project.discount ?? 0,
        project.tax ?? 0,
        project.budget,
        project.quotationId ?? null,
        JSON.stringify(project.revisionComments ?? []),
        JSON.stringify(project.submissionHistory ?? []),
        logEntry.actorName,
        project.restDays ?? 0,
        project.internalEquipmentRestPercent ?? 0,
        project.externalEquipmentRestPercent ?? 0,
        project.internalEmployeesRestPercent ?? 0,
        project.externalStaffRestPercent ?? 0,
        project.originalResourceSellingAmount ?? 0,
        project.restDeductionAmount ?? 0,
        project.netResourceSellingAmount ?? 0,
        JSON.stringify(project.logisticsCosts ?? []),
        project.logisticsCostSubtotal ?? 0,
        JSON.stringify(project.additionalCosts ?? []),
        project.additionalCostSubtotal ?? 0,
      ],
    );

    await client.query("DELETE FROM project_resource_allocations WHERE project_id = $1", [
      project.id,
    ]);
    for (const alloc of allocations) {
      await client.query(
        `INSERT INTO project_resource_allocations (
           id, allocation_code, project_id, resource_type, resource_source, resource_id,
           resource_label, supplier_id, supplier_name, assigned_function, quantity, unit_type,
           start_datetime, end_datetime, original_currency, cost_rate, selling_rate,
           exchange_rate, discount_percent, tax_percent, total_cost, total_selling,
           booking_status, linked_crew_allocation_id, linked_equipment_booking_id,
           linked_service_allocation_id, notes
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27
         )`,
        [
          randomUUID(),
          alloc.allocationCode,
          alloc.projectId,
          alloc.resourceType,
          alloc.resourceSource,
          alloc.resourceId,
          alloc.resourceLabel,
          alloc.supplierId ?? null,
          alloc.supplierName ?? null,
          alloc.assignedFunction,
          alloc.quantity,
          alloc.unitType,
          alloc.startDateTime,
          alloc.endDateTime,
          alloc.originalCurrency,
          alloc.costRate,
          alloc.sellingRate,
          alloc.exchangeRate,
          alloc.discountPercent,
          alloc.taxPercent,
          alloc.totalCost,
          alloc.totalSelling,
          alloc.bookingStatus,
          alloc.linkedCrewAllocationId ?? null,
          alloc.linkedEquipmentBookingId ?? null,
          alloc.linkedServiceAllocationId ?? null,
          alloc.notes,
        ],
      );
    }

    await client.query(
      `INSERT INTO project_activity_logs (id, project_id, action, summary, actor_name, actor_role)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        randomUUID(),
        logEntry.projectId,
        logEntry.action,
        logEntry.summary,
        logEntry.actorName,
        logEntry.actorRole,
      ],
    );

    await client.query("COMMIT");
  } catch (err) {
    if (isConnectionFailure(err)) pgUnavailable = true;
    if (client) await client.query("ROLLBACK").catch(() => {});
  } finally {
    client?.release();
  }
}

export async function transitionProjectWorkflow(
  projectId: string,
  payload:
    | { action: "submit" }
    | { action: "approve"; comment?: string }
    | { action: "request_changes"; comment: string }
    | { action: "reject"; comment?: string }
    | { action: "update_execution"; status: ProjectProgressStatus; progress: number },
  actor: { name: string; role: string },
): Promise<ProjectRecordBundle> {
  return withProjectLock(async () => {
    const store = getProjectsMemoryStore();
    const project = store.projects.find((p) => p.id === projectId);
    if (!project) {
      throw new ProjectDomainError(404, "PROJECT_NOT_FOUND", `Project ${projectId} was not found.`);
    }

    const allocations = store.allocations.filter((a) => a.projectId === projectId);
    const crewWs = await getCrewWorkspace();
    const equipWs = await getEquipmentWorkspace();
    const srvWs = await getServicesWorkspace();
    const today = todayIso();

    if (payload.action === "update_execution") {
      const updatedProject: Project = {
        ...project,
        progressStatus: payload.status,
        status: project.approvalStatus === "Rejected" ? "Rejected" : payload.status,
        progress: Math.min(100, Math.max(0, Number(payload.progress) || 0)),
      };
      store.projects = store.projects.map((p) => (p.id === projectId ? updatedProject : p));
      const logEntry: ProjectActivityRecord = {
        id: `pact-${randomUUID()}`,
        projectId,
        action: `Execution: ${payload.status}`,
        summary: `Updated execution status to ${payload.status} (${updatedProject.progress}% progress).`,
        actorName: actor.name,
        actorRole: actor.role,
        createdAt: `${today} ${new Date().toTimeString().slice(0, 5)}`,
      };
      store.activityLogs.unshift(logEntry);
      if (isPostgresConfigured()) {
        await persistProjectTransactionPg(updatedProject, allocations, logEntry);
      }
      return {
        project: updatedProject,
        allocations,
        documents: store.documents.filter((d) => d.projectId === projectId),
        activityLogs: store.activityLogs.filter((l) => l.projectId === projectId),
      };
    }

    if (payload.action === "submit" || payload.action === "approve") {
      if (allocations.length > 0) {
        const check = validateProjectAllocations({
          projectId,
          allocations,
          existingProjectAllocations: store.allocations,
          crewStaff: crewWs.data.staff,
          crewAllocations: crewWs.data.allocations,
          internalEmployees: Object.values(users).map((u) => ({
            employeeId: u.employeeId,
            name: u.name,
            role: u.role,
            department: u.department,
            accountStatus: "Active",
          })),
          internalEquipment: equipWs.data.internalEquipment,
          kits: equipWs.data.kits,
          equipmentBookings: equipWs.data.bookings,
          equipmentMaintenance: equipWs.data.maintenanceLogs,
          suppliers: equipWs.data.suppliers,
          supplierCatalog: equipWs.data.supplierCatalog,
          externalRentals: equipWs.data.externalRentals,
          services: srvWs.data.services,
          serviceAllocations: srvWs.data.allocations,
        });
        if (!check.valid) {
          throw new ProjectDomainError(
            409,
            "RESOURCE_CONFLICT",
            check.conflicts[0]?.reason || "Resource availability conflict prevents workflow transition.",
            { conflicts: check.conflicts },
          );
        }
      }
    }

    const nextApprovalStatus: ProjectApprovalStatus =
      payload.action === "submit"
        ? "Under Review"
        : payload.action === "approve"
          ? "Approved"
          : payload.action === "request_changes"
            ? "Changes Requested"
            : "Rejected";

    const nextBookingStatus: ProjectBookingStatus =
      payload.action === "submit" || payload.action === "request_changes"
        ? "Provisional"
        : payload.action === "approve"
          ? "Confirmed"
          : "Released";

    const updatedProject: Project = {
      ...project,
      approvalStatus: nextApprovalStatus,
      status:
        payload.action === "reject"
          ? "Rejected"
          : payload.action === "approve"
            ? (project.progressStatus ?? "Upcoming")
            : project.status,
      revisionComments:
        (payload.action === "request_changes" || payload.action === "reject") &&
        payload.comment?.trim()
          ? [...(project.revisionComments ?? []), payload.comment.trim()]
          : project.revisionComments,
      submissionHistory: [
        ...(project.submissionHistory ?? []),
        { date: today, status: nextApprovalStatus, actor: actor.name },
      ],
    };

    await syncLinkedResourceHoldsMemory({
      project: updatedProject,
      allocations,
      targetBookingStatus: nextBookingStatus,
      actorName: actor.name,
    });

    // Only Approved projects create payable commitments; Draft/Under Review/Changes Requested/Rejected do not
    try {
      await syncPayableCommitmentsForProject({
        project: updatedProject,
        allocations,
        actor,
      });
    } catch (err) {
      if (err instanceof FinancePayablesError) {
        throw new ProjectDomainError(err.status, err.code, err.message, err.details);
      }
      throw err;
    }

    store.projects = store.projects.map((p) => (p.id === projectId ? updatedProject : p));
    store.allocations = [
      ...allocations,
      ...store.allocations.filter((a) => a.projectId !== projectId),
    ];

    const summaryMap = {
      submit: `Submitted ${projectId} for approval with ${allocations.length} provisional booking hold(s).`,
      approve: `CEO approved ${projectId}. Converted ${allocations.length} provisional hold(s) into Confirmed bookings.`,
      request_changes: `Requested revisions on ${projectId}${payload.action === "request_changes" && payload.comment ? `: ${payload.comment}` : "."}`,
      reject: `Rejected ${projectId}. Released all provisional resource holds back to pool.`,
    };

    const logEntry: ProjectActivityRecord = {
      id: `pact-${randomUUID()}`,
      projectId,
      action: `Workflow: ${nextApprovalStatus}`,
      summary: summaryMap[payload.action],
      actorName: actor.name,
      actorRole: actor.role,
      createdAt: `${today} ${new Date().toTimeString().slice(0, 5)}`,
    };
    store.activityLogs.unshift(logEntry);
    store.updatedAt = nowIso();

    if (isPostgresConfigured()) {
      await persistProjectTransactionPg(updatedProject, allocations, logEntry);
      await syncWorkspaceMutationPg(getEquipmentMemoryStore());
      await syncServicesWorkspacePg(getServicesMemoryStore());
    }

    return {
      project: updatedProject,
      allocations,
      documents: store.documents.filter((d) => d.projectId === projectId),
      activityLogs: store.activityLogs.filter((l) => l.projectId === projectId),
    };
  });
}

export async function addProjectDocument(
  projectId: string,
  doc: { title: string; documentType: string; fileRef: string },
  actor: { name: string; role: string },
): Promise<ProjectDocumentRecord> {
  return withProjectLock(async () => {
    const store = getProjectsMemoryStore();
    const project = store.projects.find((p) => p.id === projectId);
    if (!project) {
      throw new ProjectDomainError(404, "PROJECT_NOT_FOUND", `Project ${projectId} not found.`);
    }
    const created: ProjectDocumentRecord = {
      id: `pdoc-${randomUUID()}`,
      projectId,
      title: doc.title.trim(),
      documentType: doc.documentType.trim() || "Project Brief",
      fileRef: doc.fileRef.trim(),
      uploadedBy: actor.name,
      uploadedAt: todayIso(),
    };
    store.documents.unshift(created);
    const logEntry: ProjectActivityRecord = {
      id: `pact-${randomUUID()}`,
      projectId,
      action: "Added Document",
      summary: `Attached ${created.documentType}: "${created.title}".`,
      actorName: actor.name,
      actorRole: actor.role,
      createdAt: `${todayIso()} ${new Date().toTimeString().slice(0, 5)}`,
    };
    store.activityLogs.unshift(logEntry);

    if (isPostgresConfigured()) {
      try {
        await query(
          `INSERT INTO project_documents (id, project_id, title, document_type, file_ref, uploaded_by)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [
            randomUUID(),
            created.projectId,
            created.title,
            created.documentType,
            created.fileRef,
            created.uploadedBy,
          ],
        );
      } catch (err) {
        if (isConnectionFailure(err)) pgUnavailable = true;
      }
    }

    return created;
  });
}

export async function deleteDraftProject(
  projectId: string,
  actor: { name: string; role: string },
): Promise<void> {
  return withProjectLock(async () => {
    const store = getProjectsMemoryStore();
    const target = store.projects.find((p) => p.id === projectId);
    if (!target) {
      throw new ProjectDomainError(404, "PROJECT_NOT_FOUND", `Project ${projectId} not found.`);
    }
    if (target.approvalStatus === "Approved") {
      throw new ProjectDomainError(
        409,
        "CANNOT_DELETE_APPROVED",
        "Approved projects cannot be deleted. Reject or archive instead.",
      );
    }

    const allocations = store.allocations.filter((a) => a.projectId === projectId);
    await syncLinkedResourceHoldsMemory({
      project: target,
      allocations,
      targetBookingStatus: "Released",
      actorName: actor.name,
    });

    store.projects = store.projects.filter((p) => p.id !== projectId);
    store.allocations = store.allocations.filter((a) => a.projectId !== projectId);
    store.documents = store.documents.filter((d) => d.projectId !== projectId);
    store.activityLogs = store.activityLogs.filter((l) => l.projectId !== projectId);

    if (isPostgresConfigured()) {
      try {
        await query("DELETE FROM projects WHERE id = $1", [projectId]);
      } catch (err) {
        if (isConnectionFailure(err)) pgUnavailable = true;
      }
    }
  });
}
