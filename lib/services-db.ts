import type { PoolClient } from "pg";
import { db, isDatabaseConfigured, query } from "./db";
import { buildInitialServicesWorkspaceState } from "./services-seed";
import {
  ChinarService,
  ServiceAllocation,
  ServicesWorkspaceState,
} from "./services-types";

let memoryStore: ServicesWorkspaceState | null = null;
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
    msg.includes("EAI_AGAIN") ||
    msg.includes("ENOTFOUND") ||
    msg.includes("ECONNREFUSED")
  );
}

function getMemoryStore(): ServicesWorkspaceState {
  if (!memoryStore) {
    memoryStore = buildInitialServicesWorkspaceState();
  }
  return memoryStore;
}

export async function getServicesWorkspace(): Promise<{
  source: "postgres" | "workspace-store";
  data: ServicesWorkspaceState;
}> {
  if (!isPostgresConfigured()) {
    return { source: "workspace-store", data: getMemoryStore() };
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
    return { source: "workspace-store", data: getMemoryStore() };
  }
}

export async function syncServicesWorkspacePg(nextState: ServicesWorkspaceState): Promise<void> {
  memoryStore = nextState;
  if (!isPostgresConfigured()) return;

  let client: PoolClient | null = null;
  try {
    client = await db.connect();
    await client.query("BEGIN");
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
