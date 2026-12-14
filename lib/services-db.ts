import type { PoolClient } from "pg";
import { db, isDatabaseConfigured, query } from "./db";
import { buildInitialServicesWorkspaceState } from "./services-seed";
import {
  ChinarService,
  ServiceAllocation,
  ServicesWorkspaceState,
} from "./services-types";

const globalForServices = globalThis as typeof globalThis & {
  __cmcsServicesStore?: ServicesWorkspaceState;
};

let pgUnavailable = false;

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

export function getServicesMemoryStore(): ServicesWorkspaceState {
  if (!globalForServices.__cmcsServicesStore) {
    globalForServices.__cmcsServicesStore = buildInitialServicesWorkspaceState();
  }
  return globalForServices.__cmcsServicesStore;
}

export async function getServicesWorkspace(): Promise<{
  source: "postgres" | "workspace-store";
  data: ServicesWorkspaceState;
}> {
  if (!isPostgresConfigured()) {
    return { source: "workspace-store", data: getServicesMemoryStore() };
  }

  try {
    const [srvRows, allocRows] = await Promise.all([
      query<any>("SELECT * FROM chinar_services ORDER BY service_code ASC"),
      query<any>("SELECT * FROM chinar_service_allocations ORDER BY created_at DESC"),
    ]);

    if (srvRows.length === 0 && allocRows.length === 0) {
      return { source: "postgres", data: buildInitialServicesWorkspaceState() };
    }

    const services: ChinarService[] = srvRows.map((r) => ({
      id: r.id,
      code: r.service_code,
      name: r.name,
      serviceLine: r.service_line ?? "",
      unitType: r.unit_type,
      standardRate: Number(r.standard_rate ?? 0),
      currency: r.currency === "AFN" ? "AFN" : "USD",
      leadTime: r.lead_time ?? "",
      deliverables: r.deliverables ?? "",
      description: r.description ?? "",
      image: r.image_url || undefined,
      status: r.status,
      notes: r.notes ?? "",
      createdAt: String(r.created_at).slice(0, 10),
      updatedAt: String(r.updated_at).slice(0, 10),
    }));

    const allocations: ServiceAllocation[] = allocRows.map((r) => ({
      id: r.id,
      code: r.allocation_code,
      serviceId: r.service_id,
      serviceName: r.service_name,
      projectId: r.project_id,
      projectName: r.project_name,
      quantity: Number(r.quantity ?? 1),
      unitType: r.unit_type,
      unitRate: Number(r.unit_rate ?? 0),
      currency: r.currency === "AFN" ? "AFN" : "USD",
      totalAmount: Number(r.total_amount ?? 0),
      startDate: String(r.start_date).slice(0, 10),
      endDate: String(r.end_date).slice(0, 10),
      assignedLead: r.assigned_lead ?? "",
      status: r.status,
      notes: r.notes ?? "",
      createdAt: String(r.created_at).slice(0, 10),
    }));

    return {
      source: "postgres",
      data: {
        services,
        allocations,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    if (isConnectionFailure(error)) {
      pgUnavailable = true;
    } else {
      console.warn("Services PostgreSQL query fell back to workspace store:", error);
    }
    return { source: "workspace-store", data: getServicesMemoryStore() };
  }
}

export async function syncServicesWorkspacePg(nextState: ServicesWorkspaceState): Promise<void> {
  globalForServices.__cmcsServicesStore = nextState;
  if (!isPostgresConfigured()) return;

  let client: PoolClient | null = null;
  try {
    client = await db.connect();
    await client.query("BEGIN");
    for (const s of nextState.services) {
      await client.query(
        `INSERT INTO chinar_services (
           id, service_code, name, service_line, unit_type, standard_rate, currency,
           lead_time, deliverables, description, image_url, status, notes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (id) DO UPDATE SET
           service_code = EXCLUDED.service_code,
           name = EXCLUDED.name,
           service_line = EXCLUDED.service_line,
           unit_type = EXCLUDED.unit_type,
           standard_rate = EXCLUDED.standard_rate,
           currency = EXCLUDED.currency,
           lead_time = EXCLUDED.lead_time,
           deliverables = EXCLUDED.deliverables,
           description = EXCLUDED.description,
           image_url = EXCLUDED.image_url,
           status = EXCLUDED.status,
           notes = EXCLUDED.notes`,
        [
          s.id,
          s.code,
          s.name,
          s.serviceLine,
          s.unitType,
          s.standardRate,
          s.currency,
          s.leadTime,
          s.deliverables,
          s.description,
          s.image ?? null,
          s.status,
          s.notes,
        ],
      );
    }
    for (const a of nextState.allocations) {
      await client.query(
        `INSERT INTO chinar_service_allocations (
           id, allocation_code, service_id, service_name, project_id, project_name,
           quantity, unit_type, unit_rate, currency, total_amount, start_date, end_date,
           assigned_lead, status, notes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         ON CONFLICT (id) DO UPDATE SET
           quantity = EXCLUDED.quantity,
           unit_rate = EXCLUDED.unit_rate,
           total_amount = EXCLUDED.total_amount,
           start_date = EXCLUDED.start_date,
           end_date = EXCLUDED.end_date,
           assigned_lead = EXCLUDED.assigned_lead,
           status = EXCLUDED.status,
           notes = EXCLUDED.notes`,
        [
          a.id,
          a.code,
          a.serviceId,
          a.serviceName,
          a.projectId,
          a.projectName,
          a.quantity,
          a.unitType,
          a.unitRate,
          a.currency,
          a.totalAmount,
          a.startDate,
          a.endDate,
          a.assignedLead,
          a.status,
          a.notes,
        ],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    if (isConnectionFailure(err)) {
      pgUnavailable = true;
    }
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }
  } finally {
    client?.release();
  }
}
