import type { PoolClient } from "pg";
import { db, isDatabaseConfigured, query } from "./db";
import { buildInitialEquipmentWorkspaceState } from "./equipment-seed";
import {
  EquipmentWorkspaceState,
  EquipmentCategory,
  InternalEquipmentItem,
  EquipmentKit,
  EquipmentSupplierProfile,
  SupplierEquipmentCatalogItem,
  ExternalRentalTransaction,
  RentalPaymentRecord,
  EquipmentBooking,
  EquipmentMaintenanceRecord,
  EquipmentAuditEntry,
} from "./equipment-types";

const globalForEquipment = globalThis as typeof globalThis & {
  __cmcsEquipmentStore?: EquipmentWorkspaceState;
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
    msg.includes("EAI_AGAIN") ||
    msg.includes("ENOTFOUND") ||
    msg.includes("ECONNREFUSED")
  );
}

export function getEquipmentMemoryStore(): EquipmentWorkspaceState {
  if (!globalForEquipment.__cmcsEquipmentStore) {
    globalForEquipment.__cmcsEquipmentStore = buildInitialEquipmentWorkspaceState();
  }
  return globalForEquipment.__cmcsEquipmentStore;
}

function getMemoryStore(): EquipmentWorkspaceState {
  return getEquipmentMemoryStore();
}

export async function getEquipmentWorkspace(): Promise<{
  source: "postgres" | "workspace-store";
  data: EquipmentWorkspaceState;
}> {
  if (!isPostgresConfigured()) {
    return { source: "workspace-store", data: getMemoryStore() };
  }

  try {
    const [
      catRows,
      intRows,
      obInstRows,
      kitRows,
      kitItemRows,
      supRows,
      scatRows,
      rentRows,
      rpayRows,
      bkgRows,
      mntRows,
      audRows,
    ] = await Promise.all([
      query<any>("SELECT * FROM equipment_categories ORDER BY is_ob_van DESC, name ASC"),
      query<any>("SELECT * FROM internal_equipment WHERE deleted_at IS NULL ORDER BY equipment_code ASC"),
      query<any>("SELECT * FROM ob_van_installed_equipment ORDER BY created_at ASC"),
      query<any>("SELECT * FROM equipment_kits ORDER BY kit_code ASC"),
      query<any>("SELECT * FROM equipment_kit_items"),
      query<any>("SELECT * FROM equipment_suppliers ORDER BY name ASC"),
      query<any>("SELECT * FROM supplier_equipment_catalog ORDER BY name ASC"),
      query<any>("SELECT * FROM external_equipment_rentals ORDER BY created_at DESC"),
      query<any>("SELECT * FROM rental_payments ORDER BY payment_date DESC, created_at DESC"),
      query<any>("SELECT * FROM equipment_bookings ORDER BY usage_start_date ASC"),
      query<any>("SELECT * FROM equipment_maintenance ORDER BY service_date DESC"),
      query<any>("SELECT * FROM equipment_audit_logs ORDER BY created_at DESC LIMIT 100"),
    ]);

    if (catRows.length === 0 && intRows.length === 0) {
      return { source: "postgres", data: buildInitialEquipmentWorkspaceState() };
    }

    const categories: EquipmentCategory[] = catRows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description ?? "",
      isObVan: Boolean(r.is_ob_van),
      isSystem: Boolean(r.is_system),
      createdAt: String(r.created_at).slice(0, 10),
    }));

    const installedByVan = new Map<string, any[]>();
    for (const row of obInstRows) {
      const list = installedByVan.get(row.ob_van_id) ?? [];
      list.push({
        id: row.id,
        obVanId: row.ob_van_id,
        linkedInternalEquipmentId: row.linked_internal_equipment_id ?? undefined,
        name: row.name,
        category: row.category,
        brandModel: row.brand_model ?? "",
        serialNumber: row.serial_number ?? "",
        quantity: Number(row.quantity ?? 1),
        status: row.status,
        notes: row.notes ?? "",
      });
      installedByVan.set(row.ob_van_id, list);
    }

    const internalEquipment: InternalEquipmentItem[] = intRows.map((r) => ({
      id: r.id,
      code: r.equipment_code,
      name: r.name,
      categoryId: r.category_id ?? "",
      category: r.category_name,
      brand: r.brand ?? "",
      model: r.model ?? "",
      serialNumber: r.serial_number ?? "",
      quantity: Number(r.quantity ?? 1),
      status: r.status,
      image: r.image_url ?? undefined,
      initialValue: Number(r.initial_value ?? 0),
      currency: r.currency ?? "USD",
      company: r.company ?? "CMCS",
      functions: [r.category_name],
      ata: Boolean(r.ata),
      ataInformation: r.ata_information ?? "",
      notes: r.notes ?? "",
      obVanDetails: r.ob_van_details ?? undefined,
      installedEquipment: installedByVan.get(r.id) ?? undefined,
      createdAt: String(r.created_at).slice(0, 10),
      updatedAt: String(r.updated_at).slice(0, 10),
    }));

    const kitItemsByKit = new Map<string, any[]>();
    for (const row of kitItemRows) {
      const list = kitItemsByKit.get(row.kit_id) ?? [];
      list.push({
        internalEquipmentId: row.internal_equipment_id,
        quantity: Number(row.quantity ?? 1),
        notes: row.notes ?? "",
      });
      kitItemsByKit.set(row.kit_id, list);
    }

    const kits: EquipmentKit[] = kitRows.map((r) => ({
      id: r.id,
      code: r.kit_code,
      name: r.name,
      category: r.category_name,
      description: r.description ?? "",
      items: kitItemsByKit.get(r.id) ?? [],
      notes: r.notes ?? "",
      isActive: Boolean(r.is_active),
      createdAt: String(r.created_at).slice(0, 10),
    }));

    const suppliers: EquipmentSupplierProfile[] = supRows.map((r) => ({
      id: r.id,
      code: r.supplier_code,
      name: r.name,
      supplierType: r.supplier_type,
      contactPerson: r.contact_person ?? "",
      phone: r.phone ?? "",
      email: r.email ?? "",
      address: r.address ?? "",
      city: r.city ?? "",
      country: r.country ?? "",
      image: r.image_url || undefined,
      taxId: r.tax_id ?? "",
      notes: r.notes ?? "",
      status: r.status,
      createdAt: String(r.created_at).slice(0, 10),
    }));

    const supplierCatalog: SupplierEquipmentCatalogItem[] = scatRows.map((r) => ({
      id: r.id,
      supplierId: r.supplier_id,
      name: r.name,
      category: r.category,
      brandModel: r.brand_model ?? "",
      availableQuantity: Number(r.available_quantity ?? 1),
      dailyRate: Number(r.daily_rental_rate ?? 0),
      currency: r.currency ?? "USD",
      notes: r.notes ?? "",
      isActive: Boolean(r.is_active),
    }));

    const paymentsByRental = new Map<string, RentalPaymentRecord[]>();
    for (const p of rpayRows) {
      const list = paymentsByRental.get(p.rental_id) ?? [];
      list.push({
        id: p.id,
        rentalId: p.rental_id,
        paymentDate: String(p.payment_date).slice(0, 10),
        amount: Number(p.amount),
        paymentType: p.payment_type,
        paymentMethod: p.payment_method,
        referenceNumber: p.reference_number ?? "",
        receiptName: p.receipt_name ?? "",
        receiptData: p.receipt_data ?? undefined,
        notes: p.notes ?? "",
        recordedBy: p.recorded_by,
        createdAt: String(p.created_at),
      });
      paymentsByRental.set(p.rental_id, list);
    }

    const externalRentals: ExternalRentalTransaction[] = rentRows.map((r) => {
      const baseCost = Number(r.base_rental_cost ?? 0);
      const addCharges = Number(r.additional_charges ?? 0);
      const totalExp = Number(r.total_rental_expense ?? baseCost + addCharges);
      const paid = Number(r.amount_paid ?? 0);
      return {
        id: r.id,
        code: r.rental_code,
        supplierId: r.supplier_id,
        supplierName: r.supplier_name,
        catalogItemId: r.catalog_item_id ?? undefined,
        projectId: r.project_id,
        projectName: r.project_name,
        equipmentName: r.equipment_name,
        category: r.category,
        brandModel: r.brand_model ?? "",
        quantity: Number(r.quantity ?? 1),
        dailyRate: Number(r.daily_rate ?? 0),
        receivingDate: String(r.receiving_date).slice(0, 10),
        expectedReturnDate: String(r.expected_return_date).slice(0, 10),
        actualReturnDate: r.actual_return_date ? String(r.actual_return_date).slice(0, 10) : undefined,
        durationDays: Number(r.duration_days ?? 1),
        baseRentalCost: baseCost,
        additionalCharges: addCharges,
        additionalChargesNote: r.additional_charges_note ?? "",
        totalRentalExpense: totalExp,
        securityDeposit: Number(r.security_deposit ?? 0),
        securityDepositStatus: r.security_deposit_status,
        amountPaid: paid,
        remainingBalance: Math.max(0, totalExp - paid),
        paymentStatus: r.payment_status,
        conditionOnReceive: r.condition_on_receive,
        conditionOnReturn: r.condition_on_return ?? undefined,
        linkedExpenseId: r.linked_expense_id ?? undefined,
        notes: r.notes ?? "",
        payments: paymentsByRental.get(r.id) ?? [],
        createdBy: r.created_by ?? "Wali Khan",
        createdAt: String(r.created_at).slice(0, 10),
        updatedAt: String(r.updated_at).slice(0, 10),
      };
    });

    const bookings: EquipmentBooking[] = bkgRows.map((r) => ({
      id: r.id,
      code: r.booking_code,
      projectId: r.project_id,
      projectName: r.project_name,
      allocationType: r.allocation_type,
      internalEquipmentId: r.internal_equipment_id ?? undefined,
      kitId: r.kit_id ?? undefined,
      externalRentalId: r.external_rental_id ?? undefined,
      itemLabel: r.item_label,
      quantity: Number(r.quantity ?? 1),
      bookingDate: String(r.booking_date).slice(0, 10),
      collectionDate: String(r.collection_date).slice(0, 10),
      usageStartDate: String(r.usage_start_date).slice(0, 10),
      usageEndDate: String(r.usage_end_date).slice(0, 10),
      returnDate: String(r.return_date).slice(0, 10),
      actualReturnedDate: r.actual_returned_date ? String(r.actual_returned_date).slice(0, 10) : undefined,
      status: r.status,
      notes: r.notes ?? "",
      createdBy: r.created_by,
      createdAt: String(r.created_at).slice(0, 10),
    }));

    const maintenanceLogs: EquipmentMaintenanceRecord[] = mntRows.map((r) => ({
      id: r.id,
      code: r.maintenance_code,
      internalEquipmentId: r.internal_equipment_id,
      equipmentName: r.equipment_name,
      maintenanceType: r.maintenance_type,
      issueTitle: r.issue_title,
      serviceDate: String(r.service_date).slice(0, 10),
      completionDate: r.completion_date ? String(r.completion_date).slice(0, 10) : undefined,
      vendorOrTechnician: r.vendor_or_technician ?? "",
      cost: Number(r.cost ?? 0),
      currency: r.currency ?? "USD",
      status: r.status,
      notes: r.notes ?? "",
      loggedBy: r.logged_by,
      createdAt: String(r.created_at).slice(0, 10),
    }));

    const auditLogs: EquipmentAuditEntry[] = audRows.map((r) => ({
      id: r.id,
      entityType: r.entity_type,
      entityId: r.entity_id,
      entityLabel: r.entity_label,
      action: r.action,
      actorName: r.actor_name,
      actorRole: r.actor_role,
      summary: typeof r.details?.summary === "string" ? r.details.summary : r.action,
      createdAt: String(r.created_at),
    }));

    return {
      source: "postgres",
      data: {
        categories,
        internalEquipment,
        kits,
        suppliers,
        supplierCatalog,
        externalRentals,
        bookings,
        maintenanceLogs,
        auditLogs,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    if (isConnectionFailure(err)) {
      pgUnavailable = true;
    } else {
      console.warn("Equipment PostgreSQL query fell back to workspace store:", err);
    }
    return { source: "workspace-store", data: getMemoryStore() };
  }
}

export async function recordAuditEntryPg(entry: Omit<EquipmentAuditEntry, "id" | "createdAt">) {
  if (!isPostgresConfigured()) return;
  try {
    await query(
      `INSERT INTO equipment_audit_logs (entity_type, entity_id, entity_label, action, actor_name, actor_role, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [
        entry.entityType,
        entry.entityId,
        entry.entityLabel,
        entry.action,
        entry.actorName,
        entry.actorRole,
        JSON.stringify({ summary: entry.summary }),
      ],
    );
  } catch (err) {
    if (isConnectionFailure(err)) {
      pgUnavailable = true;
    }
  }
}

export async function syncWorkspaceMutationPg(nextState: EquipmentWorkspaceState): Promise<void> {
  globalForEquipment.__cmcsEquipmentStore = nextState;
  if (!isPostgresConfigured()) return;

  let client: PoolClient | null = null;
  try {
    client = await db.connect();
    await client.query("BEGIN");
    for (const cat of nextState.categories) {
      await client.query(
        `INSERT INTO equipment_categories (name, description, is_ob_van, is_system)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description`,
        [cat.name, cat.description, cat.isObVan, cat.isSystem],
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
