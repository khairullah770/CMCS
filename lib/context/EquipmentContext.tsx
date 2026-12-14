"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  BookingConflictDetail,
  EquipmentAuditEntry,
  EquipmentBooking,
  EquipmentBookingStatus,
  EquipmentCategory,
  EquipmentCondition,
  EquipmentKit,
  EquipmentMaintenanceRecord,
  EquipmentSupplierProfile,
  EquipmentWorkspaceState,
  ExternalRentalTransaction,
  InternalEquipmentItem,
  ObVanDetails,
  ObVanInstalledItem,
  RentalPaymentRecord,
  RentalPaymentType,
  SecurityDepositStatus,
  SupplierEquipmentCatalogItem,
} from "../equipment-types";
import { buildInitialEquipmentWorkspaceState } from "../equipment-seed";
import {
  calculateRentalFinancials,
  checkInternalBookingAvailability,
  deriveNextSequentialCode,
} from "../equipment-logic";
import { Expense, Project, Role } from "../types";
import { safeParseJson } from "../safe-json";

const STORAGE_KEY = "cmcs-equipment-workspace-v1";
const EXPENSES_STORAGE_KEY = "cmcsExpenses";

type ActionResult<T = unknown> =
  | { ok: true; data?: T }
  | { ok: false; error: string; conflicts?: BookingConflictDetail[] };

export type EquipmentContextValue = {
  state: EquipmentWorkspaceState;
  role: Role;
  actorName: string;
  canManageOperations: boolean;
  canManageFinancePayments: boolean;
  canViewOnly: boolean;
  refreshWorkspace: () => Promise<void>;

  // Categories
  createCategory: (name: string, description?: string) => ActionResult<EquipmentCategory>;
  renameCategory: (id: string, name: string, description?: string) => ActionResult;
  deleteCategory: (id: string) => ActionResult;

  // Internal equipment & OB Van
  saveInternalEquipment: (
    item: Omit<InternalEquipmentItem, "id" | "code" | "createdAt" | "updatedAt"> & { id?: string; code?: string },
  ) => ActionResult<InternalEquipmentItem>;
  deleteInternalEquipment: (id: string) => ActionResult;
  saveObVanDetails: (obVanId: string, details: ObVanDetails) => ActionResult;
  addObVanInstalledItem: (
    obVanId: string,
    item: Omit<ObVanInstalledItem, "id" | "obVanId">,
  ) => ActionResult;
  updateObVanInstalledItem: (obVanId: string, item: ObVanInstalledItem) => ActionResult;
  removeObVanInstalledItem: (obVanId: string, itemId: string) => ActionResult;

  // Kits (non-inventory bundles)
  saveKit: (
    kit: Omit<EquipmentKit, "id" | "code" | "createdAt"> & { id?: string; code?: string },
  ) => ActionResult<EquipmentKit>;
  deleteKit: (id: string) => ActionResult;

  // Suppliers & Catalog
  saveSupplier: (
    supplier: Omit<EquipmentSupplierProfile, "id" | "code" | "createdAt"> & { id?: string; code?: string },
  ) => ActionResult<EquipmentSupplierProfile>;
  deleteSupplier: (id: string) => ActionResult;
  saveSupplierCatalogItem: (
    item: Omit<SupplierEquipmentCatalogItem, "id"> & { id?: string },
  ) => ActionResult<SupplierEquipmentCatalogItem>;
  deleteSupplierCatalogItem: (id: string) => ActionResult;

  // External Rentals & Payments
  createExternalRental: (input: {
    supplierId: string;
    catalogItemId?: string;
    projectId: string;
    projectName: string;
    equipmentName: string;
    category?: string;
    brandModel: string;
    quantity: number;
    dailyRate: number;
    receivingDate: string;
    expectedReturnDate: string;
    additionalCharges?: number;
    additionalChargesNote?: string;
    securityDeposit?: number;
    initialPaidAmount?: number;
    initialPaymentMethod?: string;
    initialPaymentRef?: string;
    conditionOnReceive: EquipmentCondition;
    notes?: string;
    alsoAllocateToProject?: boolean;
  }) => ActionResult<ExternalRentalTransaction>;
  updateRentalReturnAndCondition: (input: {
    rentalId: string;
    actualReturnDate?: string;
    expectedReturnDate?: string;
    conditionOnReturn?: EquipmentCondition;
    additionalCharges?: number;
    additionalChargesNote?: string;
    notes?: string;
  }) => ActionResult<ExternalRentalTransaction>;
  recordRentalPayment: (input: {
    rentalId: string;
    paymentDate: string;
    amount: number;
    paymentType: RentalPaymentType;
    paymentMethod: string;
    referenceNumber?: string;
    receiptName?: string;
    receiptData?: string;
    notes?: string;
  }) => ActionResult<ExternalRentalTransaction>;
  updateSecurityDepositStatus: (
    rentalId: string,
    status: SecurityDepositStatus,
    note?: string,
  ) => ActionResult;
  removeExternalRental: (rentalId: string) => ActionResult;

  // Project Bookings & Availability
  createBooking: (input: {
    projectId: string;
    projectName: string;
    allocationType: "Internal" | "Kit" | "External";
    internalEquipmentId?: string;
    kitId?: string;
    externalRentalId?: string;
    quantity: number;
    bookingDate: string;
    collectionDate: string;
    usageStartDate: string;
    usageEndDate: string;
    returnDate: string;
    notes?: string;
  }) => ActionResult<EquipmentBooking>;
  updateBookingStatus: (
    bookingId: string,
    status: EquipmentBookingStatus,
    actualReturnedDate?: string,
  ) => ActionResult;

  // Maintenance
  saveMaintenanceLog: (
    record: Omit<EquipmentMaintenanceRecord, "id" | "code" | "loggedBy" | "createdAt"> & {
      id?: string;
      code?: string;
    },
  ) => ActionResult<EquipmentMaintenanceRecord>;
  completeMaintenanceLog: (maintenanceId: string, completionDate: string, notes?: string) => ActionResult;
};

const EquipmentContext = createContext<EquipmentContextValue | null>(null);

function makeUid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function makeAudit(
  entityType: EquipmentAuditEntry["entityType"],
  entityId: string,
  entityLabel: string,
  action: string,
  actorName: string,
  actorRole: Role,
  summary: string,
): EquipmentAuditEntry {
  return {
    id: makeUid("EAUD"),
    entityType,
    entityId,
    entityLabel,
    action,
    actorName,
    actorRole,
    summary,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Connects external rental expenses (strictly excluding refundable security deposit)
 * into the shared Finance Expenses localStorage ledger (`cmcsExpenses`) if present/readable.
 */
const SYNCED_RENTAL_EXPENSES_KEY = "cmcsSyncedRentalExpenses";

function syncExternalRentalsToExpenses(rentals: ExternalRentalTransaction[]) {
  if (typeof window === "undefined") return;
  try {
    const syncedRentals: Expense[] = rentals.map((r) => {
      const expenseStatus: Expense["status"] =
        r.paymentStatus === "Paid"
          ? "Paid"
          : r.paymentStatus === "Partially Paid"
          ? "Approved"
          : "Pending Approval";

      return {
        id: r.linkedExpenseId || `EXP-RENT-${r.code}`,
        projectId: r.projectId,
        project: r.projectName,
        title: `External Rental: ${r.equipmentName} (${r.code})`,
        category: "Equipment Rental",
        description: `${r.quantity} × ${r.equipmentName} (${r.durationDays} days @ $${r.dailyRate}/day)${
          r.additionalCharges > 0 ? ` + $${r.additionalCharges} additional charges` : ""
        }. Refundable deposit ($${r.securityDeposit}) tracked separately.`,
        amount: r.totalRentalExpense,
        expenseDate: r.receivingDate,
        vendor: r.supplierName,
        paymentMethod: r.payments[0]?.paymentMethod || "Bank Transfer",
        receiptName: r.payments.find((p) => p.receiptName)?.receiptName || "",
        status: expenseStatus,
        submittedBy: r.createdBy,
        history: [
          {
            status: "Pending Approval",
            date: r.createdAt,
            actor: r.createdBy,
            note: `Synced from external rental ${r.code}`,
          },
          ...(r.paymentStatus === "Paid"
            ? [
                {
                  status: "Paid" as const,
                  date: r.payments[r.payments.length - 1]?.paymentDate || r.updatedAt,
                  actor: r.payments[r.payments.length - 1]?.recordedBy || "Finance",
                  note: "Rental expense fully settled",
                },
              ]
            : []),
        ],
      };
    });

    window.localStorage.setItem(SYNCED_RENTAL_EXPENSES_KEY, JSON.stringify(syncedRentals));

    const raw = window.localStorage.getItem(EXPENSES_STORAGE_KEY);
    if (!raw) return;
    const existing: Expense[] = JSON.parse(raw);
    if (!Array.isArray(existing)) return;

    const nonRentalExpenses = existing.filter((e) => !e.id.startsWith("EXP-RENT-"));
    window.localStorage.setItem(
      EXPENSES_STORAGE_KEY,
      JSON.stringify([...syncedRentals, ...nonRentalExpenses]),
    );
  } catch {
    // Do not disrupt equipment workflow if expense ledger cannot be updated
  }
}

export function EquipmentProvider({
  children,
  role,
  actorName,
  onNotify,
}: {
  children: React.ReactNode;
  role: Role;
  actorName: string;
  projects?: Project[];
  onNotify?: (message: string) => void;
}) {
  const [state, setState] = useState<EquipmentWorkspaceState>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as EquipmentWorkspaceState;
          if (parsed && Array.isArray(parsed.internalEquipment) && Array.isArray(parsed.categories)) {
            return parsed;
          }
        }
      } catch {
        // Fallback cleanly to initial seed
      }
    }
    return buildInitialEquipmentWorkspaceState();
  });

  const refreshWorkspace = useCallback(async () => {
    try {
      const res = await fetch("/api/equipment", { cache: "no-store" });
      if (!res.ok) return;
      const payload = await safeParseJson<{
        success?: boolean;
        source?: string;
        data?: EquipmentWorkspaceState;
      }>(res);
      if (!payload?.success || !payload.data) return;
      setState(payload.data);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload.data));
        } catch {
          // ignore storage quota errors
        }
      }
    } catch {
      // Keep current state on transient failure
    }
  }, []);

  // Sync with backend API on mount if Postgres is populated
  useEffect(() => {
    let active = true;
    fetch("/api/equipment", { cache: "no-store" })
      .then((res) => (res.ok ? safeParseJson<{ success?: boolean; source?: string; data?: EquipmentWorkspaceState }>(res) : null))
      .then((payload) => {
        if (!active || !payload?.success || payload.source !== "postgres" || !payload.data) return;
        setState(payload.data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const persistAndSync = useCallback(
    (
      updater: (prev: EquipmentWorkspaceState) => EquipmentWorkspaceState,
      auditMeta?: {
        entityType: EquipmentAuditEntry["entityType"];
        entityId: string;
        entityLabel: string;
        action: string;
        summary: string;
      },
      toastMessage?: string,
    ) => {
      setState((prev) => {
        const next = updater(prev);
        const withAudit: EquipmentWorkspaceState = auditMeta
          ? {
              ...next,
              auditLogs: [
                makeAudit(
                  auditMeta.entityType,
                  auditMeta.entityId,
                  auditMeta.entityLabel,
                  auditMeta.action,
                  actorName,
                  role,
                  auditMeta.summary,
                ),
                ...next.auditLogs,
              ].slice(0, 120),
              updatedAt: new Date().toISOString(),
            }
          : { ...next, updatedAt: new Date().toISOString() };

        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(withAudit));
          } catch {
            // ignore storage quota errors
          }
        }

        syncExternalRentalsToExpenses(withAudit.externalRentals);

        // Background API persistence sync
        fetch("/api/equipment", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-cmcs-role": role,
            "x-cmcs-actor": actorName,
          },
          body: JSON.stringify({
            action: "sync_state",
            state: withAudit,
            audit: auditMeta,
          }),
        }).catch(() => {});

        return withAudit;
      });

      if (toastMessage && onNotify) {
        onNotify(toastMessage);
      }
    },
    [actorName, onNotify, role],
  );

  const canManageOperations =
    role === "hoo" || role === "ceo" || role === "admin";
  const canManageFinancePayments = role === "finance" || role === "ceo";
  const canViewOnly = !canManageOperations && !canManageFinancePayments;

  const createCategory = useCallback(
    (name: string, description = ""): ActionResult<EquipmentCategory> => {
      const trimmed = name.trim();
      if (!trimmed) return { ok: false, error: "Category name is required." };
      if (state.categories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
        return { ok: false, error: `Category "${trimmed}" already exists.` };
      }
      const cat: EquipmentCategory = {
        id: makeUid("CAT"),
        name: trimmed,
        description: description.trim(),
        isObVan: false,
        isSystem: false,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      persistAndSync(
        (prev) => ({ ...prev, categories: [...prev.categories, cat] }),
        {
          entityType: "Category",
          entityId: cat.id,
          entityLabel: cat.name,
          action: "Created category",
          summary: `Created custom equipment category "${cat.name}".`,
        },
        `Category "${cat.name}" created.`,
      );
      return { ok: true, data: cat };
    },
    [persistAndSync, state.categories],
  );

  const renameCategory = useCallback(
    (id: string, name: string, description?: string): ActionResult => {
      const target = state.categories.find((c) => c.id === id);
      if (!target) return { ok: false, error: "Category not found." };
      if (target.isObVan) return { ok: false, error: "The OB Van category cannot be renamed." };
      const trimmed = name.trim();
      if (!trimmed) return { ok: false, error: "Category name is required." };
      if (
        state.categories.some(
          (c) => c.id !== id && c.name.toLowerCase() === trimmed.toLowerCase(),
        )
      ) {
        return { ok: false, error: `Category "${trimmed}" already exists.` };
      }
      persistAndSync(
        (prev) => ({
          ...prev,
          categories: prev.categories.map((c) =>
            c.id === id
              ? { ...c, name: trimmed, description: description ?? c.description }
              : c,
          ),
          internalEquipment: prev.internalEquipment.map((item) =>
            item.categoryId === id || item.category === target.name
              ? {
                  ...item,
                  category: trimmed,
                  functions: item.functions.map((f) => (f === target.name ? trimmed : f)),
                }
              : item,
          ),
        }),
        {
          entityType: "Category",
          entityId: id,
          entityLabel: trimmed,
          action: "Updated category",
          summary: `Renamed category "${target.name}" to "${trimmed}".`,
        },
        `Category updated to "${trimmed}".`,
      );
      return { ok: true };
    },
    [persistAndSync, state.categories],
  );

  const deleteCategory = useCallback(
    (id: string): ActionResult => {
      const target = state.categories.find((c) => c.id === id);
      if (!target) return { ok: false, error: "Category not found." };
      if (target.isObVan || target.isSystem) {
        return { ok: false, error: `System category "${target.name}" cannot be deleted.` };
      }
      const inUse = state.internalEquipment.some(
        (e) => e.categoryId === id || e.category === target.name,
      );
      if (inUse) {
        return {
          ok: false,
          error: `Cannot delete "${target.name}" while equipment items are assigned to it.`,
        };
      }
      persistAndSync(
        (prev) => ({
          ...prev,
          categories: prev.categories.filter((c) => c.id !== id),
        }),
        {
          entityType: "Category",
          entityId: id,
          entityLabel: target.name,
          action: "Deleted category",
          summary: `Deleted unused custom category "${target.name}".`,
        },
        `Category "${target.name}" removed.`,
      );
      return { ok: true };
    },
    [persistAndSync, state.categories, state.internalEquipment],
  );

  const saveInternalEquipment = useCallback(
    (
      input: Omit<InternalEquipmentItem, "id" | "code" | "createdAt" | "updatedAt"> & {
        id?: string;
        code?: string;
      },
    ): ActionResult<InternalEquipmentItem> => {
      if (!input.name.trim()) return { ok: false, error: "Equipment name is required." };
      if (input.quantity < 1) return { ok: false, error: "Quantity must be at least 1." };
      const existing = input.id
        ? state.internalEquipment.find((i) => i.id === input.id)
        : undefined;
      const code =
        input.code?.trim() ||
        existing?.code ||
        deriveNextSequentialCode(
          "EQP-",
          state.internalEquipment.map((i) => i.code),
        );

      const today = new Date().toISOString().slice(0, 10);
      const saved: InternalEquipmentItem = {
        ...input,
        id: existing?.id ?? code,
        code,
        company: "Chinar",
        categoryId: input.categoryId ?? existing?.categoryId ?? "",
        category: input.category?.trim() ?? existing?.category ?? "",
        functions: input.functions ?? existing?.functions ?? [],
        createdAt: existing?.createdAt ?? today,
        updatedAt: today,
      };

      persistAndSync(
        (prev) => ({
          ...prev,
          internalEquipment: existing
            ? prev.internalEquipment.map((item) => (item.id === existing.id ? saved : item))
            : [saved, ...prev.internalEquipment],
        }),
        {
          entityType: "InternalEquipment",
          entityId: saved.id,
          entityLabel: `${saved.code} • ${saved.name}`,
          action: existing ? "Updated internal equipment" : "Added internal equipment",
          summary: `${existing ? "Updated" : "Registered"} ${saved.name} (Qty ${saved.quantity}, Status ${saved.status}).`,
        },
        `${saved.name} (${saved.code}) ${existing ? "updated" : "added"}.`,
      );
      return { ok: true, data: saved };
    },
    [persistAndSync, state.internalEquipment],
  );

  const deleteInternalEquipment = useCallback(
    (id: string): ActionResult => {
      const target = state.internalEquipment.find((e) => e.id === id);
      if (!target) return { ok: false, error: "Equipment not found." };
      const activeBooking = state.bookings.find(
        (b) =>
          b.internalEquipmentId === id &&
          (b.status === "Booked" || b.status === "Collected" || b.status === "In Use"),
      );
      if (activeBooking) {
        return {
          ok: false,
          error: `Cannot delete ${target.name} while active booking ${activeBooking.code} references it.`,
        };
      }
      persistAndSync(
        (prev) => ({
          ...prev,
          internalEquipment: prev.internalEquipment.filter((e) => e.id !== id),
          kits: prev.kits.map((kit) => ({
            ...kit,
            items: kit.items.filter((ki) => ki.internalEquipmentId !== id),
          })),
        }),
        {
          entityType: "InternalEquipment",
          entityId: target.id,
          entityLabel: `${target.code} • ${target.name}`,
          action: "Removed internal equipment",
          summary: `Removed ${target.name} (${target.code}) from internal inventory.`,
        },
        `${target.name} removed from inventory.`,
      );
      return { ok: true };
    },
    [persistAndSync, state.bookings, state.internalEquipment],
  );

  const saveObVanDetails = useCallback(
    (obVanId: string, details: ObVanDetails): ActionResult => {
      const van = state.internalEquipment.find((e) => e.id === obVanId);
      if (!van) return { ok: false, error: "OB Van record not found." };
      persistAndSync(
        (prev) => ({
          ...prev,
          internalEquipment: prev.internalEquipment.map((item) =>
            item.id === obVanId
              ? { ...item, obVanDetails: details, updatedAt: new Date().toISOString().slice(0, 10) }
              : item,
          ),
        }),
        {
          entityType: "InternalEquipment",
          entityId: van.id,
          entityLabel: `${van.code} • ${van.name}`,
          action: "Updated OB Van specs",
          summary: `Updated OB Van vehicle details (${details.unitCode}, ${details.plateNumber}).`,
        },
        `OB Van specs saved for ${van.name}.`,
      );
      return { ok: true };
    },
    [persistAndSync, state.internalEquipment],
  );

  const addObVanInstalledItem = useCallback(
    (obVanId: string, item: Omit<ObVanInstalledItem, "id" | "obVanId">): ActionResult => {
      const van = state.internalEquipment.find((e) => e.id === obVanId);
      if (!van) return { ok: false, error: "OB Van record not found." };
      if (!item.name.trim()) return { ok: false, error: "Installed equipment name is required." };
      const newEntry: ObVanInstalledItem = {
        ...item,
        id: makeUid("OBINST"),
        obVanId,
      };
      persistAndSync(
        (prev) => ({
          ...prev,
          internalEquipment: prev.internalEquipment.map((eq) =>
            eq.id === obVanId
              ? { ...eq, installedEquipment: [...(eq.installedEquipment ?? []), newEntry] }
              : eq,
          ),
        }),
        {
          entityType: "InternalEquipment",
          entityId: van.id,
          entityLabel: `${van.code} • ${van.name}`,
          action: "Added OB Van installed gear",
          summary: `Installed "${newEntry.name}" (Qty ${newEntry.quantity}) on ${van.name}.`,
        },
        `Added "${newEntry.name}" to ${van.name}.`,
      );
      return { ok: true };
    },
    [persistAndSync, state.internalEquipment],
  );

  const updateObVanInstalledItem = useCallback(
    (obVanId: string, item: ObVanInstalledItem): ActionResult => {
      persistAndSync(
        (prev) => ({
          ...prev,
          internalEquipment: prev.internalEquipment.map((eq) =>
            eq.id === obVanId
              ? {
                  ...eq,
                  installedEquipment: (eq.installedEquipment ?? []).map((entry) =>
                    entry.id === item.id ? item : entry,
                  ),
                }
              : eq,
          ),
        }),
        undefined,
        `Updated installed item "${item.name}".`,
      );
      return { ok: true };
    },
    [persistAndSync],
  );

  const removeObVanInstalledItem = useCallback(
    (obVanId: string, itemId: string): ActionResult => {
      persistAndSync(
        (prev) => ({
          ...prev,
          internalEquipment: prev.internalEquipment.map((eq) =>
            eq.id === obVanId
              ? {
                  ...eq,
                  installedEquipment: (eq.installedEquipment ?? []).filter(
                    (entry) => entry.id !== itemId,
                  ),
                }
              : eq,
          ),
        }),
        undefined,
        "Installed item removed from OB Van.",
      );
      return { ok: true };
    },
    [persistAndSync],
  );

  const saveKit = useCallback(
    (
      kitInput: Omit<EquipmentKit, "id" | "code" | "createdAt"> & { id?: string; code?: string },
    ): ActionResult<EquipmentKit> => {
      if (!kitInput.name.trim()) return { ok: false, error: "Rate card name is required." };
      if (!kitInput.items.length) {
        return { ok: false, error: "Select at least one internal equipment item for this rate card." };
      }
      const existing = kitInput.id ? state.kits.find((k) => k.id === kitInput.id) : undefined;
      const code =
        kitInput.code?.trim() ||
        existing?.code ||
        deriveNextSequentialCode(
          "KIT-",
          state.kits.map((k) => k.code),
        );
      const saved: EquipmentKit = {
        ...kitInput,
        category: kitInput.category?.trim() ?? "",
        id: existing?.id ?? makeUid("KIT"),
        code,
        createdAt: existing?.createdAt ?? new Date().toISOString().slice(0, 10),
      };
      persistAndSync(
        (prev) => ({
          ...prev,
          kits: existing
            ? prev.kits.map((k) => (k.id === existing.id ? saved : k))
            : [saved, ...prev.kits],
        }),
        {
          entityType: "Kit",
          entityId: saved.id,
          entityLabel: `${saved.code} • ${saved.name}`,
          action: existing ? "Updated rate card" : "Created rate card",
          summary: `${existing ? "Updated" : "Created"} virtual rate card "${saved.name}" bundling ${saved.items.length} physical asset type(s).`,
        },
        `Rate card "${saved.name}" ${existing ? "updated" : "created"}.`,
      );
      return { ok: true, data: saved };
    },
    [persistAndSync, state.kits],
  );

  const deleteKit = useCallback(
    (id: string): ActionResult => {
      const target = state.kits.find((k) => k.id === id);
      if (!target) return { ok: false, error: "Rate card not found." };
      const inActiveBooking = state.bookings.some(
        (b) => b.kitId === id && (b.status === "Booked" || b.status === "Collected" || b.status === "In Use"),
      );
      if (inActiveBooking) {
        return { ok: false, error: `Rate card "${target.name}" is used by an active booking.` };
      }
      persistAndSync(
        (prev) => ({ ...prev, kits: prev.kits.filter((k) => k.id !== id) }),
        {
          entityType: "Kit",
          entityId: id,
          entityLabel: target.name,
          action: "Deleted rate card",
          summary: `Deleted rate card "${target.name}".`,
        },
        `Rate card "${target.name}" removed.`,
      );
      return { ok: true };
    },
    [persistAndSync, state.bookings, state.kits],
  );

  const saveSupplier = useCallback(
    (
      input: Omit<EquipmentSupplierProfile, "id" | "code" | "createdAt"> & {
        id?: string;
        code?: string;
      },
    ): ActionResult<EquipmentSupplierProfile> => {
      if (!input.name.trim()) return { ok: false, error: "Supplier / company name is required." };
      const existing = input.id ? state.suppliers.find((s) => s.id === input.id) : undefined;
      const code =
        input.code?.trim() ||
        existing?.code ||
        deriveNextSequentialCode(
          "SUP-",
          state.suppliers.map((s) => s.code),
        );
      const saved: EquipmentSupplierProfile = {
        ...input,
        id: existing?.id ?? makeUid("SUP"),
        code,
        createdAt: existing?.createdAt ?? new Date().toISOString().slice(0, 10),
      };
      persistAndSync(
        (prev) => ({
          ...prev,
          suppliers: existing
            ? prev.suppliers.map((s) => (s.id === existing.id ? saved : s))
            : [saved, ...prev.suppliers],
          externalRentals: existing
            ? prev.externalRentals.map((r) =>
                r.supplierId === existing.id ? { ...r, supplierName: saved.name } : r,
              )
            : prev.externalRentals,
        }),
        {
          entityType: "Supplier",
          entityId: saved.id,
          entityLabel: `${saved.code} • ${saved.name}`,
          action: existing ? "Updated supplier" : "Registered supplier",
          summary: `${existing ? "Updated" : "Registered"} external rental supplier "${saved.name}".`,
        },
        `Supplier "${saved.name}" ${existing ? "updated" : "registered"}.`,
      );
      return { ok: true, data: saved };
    },
    [persistAndSync, state.suppliers],
  );

  const deleteSupplier = useCallback(
    (id: string): ActionResult => {
      const target = state.suppliers.find((s) => s.id === id);
      if (!target) return { ok: false, error: "Supplier not found." };
      const hasRentals = state.externalRentals.some((r) => r.supplierId === id);
      if (hasRentals) {
        return {
          ok: false,
          error: `Cannot delete supplier "${target.name}" because rental transaction history exists. Mark inactive instead.`,
        };
      }
      persistAndSync(
        (prev) => ({
          ...prev,
          suppliers: prev.suppliers.filter((s) => s.id !== id),
          supplierCatalog: prev.supplierCatalog.filter((c) => c.supplierId !== id),
        }),
        {
          entityType: "Supplier",
          entityId: id,
          entityLabel: target.name,
          action: "Removed supplier",
          summary: `Removed unused supplier "${target.name}".`,
        },
        `Supplier "${target.name}" deleted.`,
      );
      return { ok: true };
    },
    [persistAndSync, state.externalRentals, state.suppliers],
  );

  const saveSupplierCatalogItem = useCallback(
    (item: Omit<SupplierEquipmentCatalogItem, "id"> & { id?: string }): ActionResult<SupplierEquipmentCatalogItem> => {
      if (!item.name.trim()) return { ok: false, error: "Equipment name is required." };
      if (item.dailyRate < 0) return { ok: false, error: "Daily rental price cannot be negative." };
      const existing = item.id ? state.supplierCatalog.find((c) => c.id === item.id) : undefined;
      const saved: SupplierEquipmentCatalogItem = {
        ...item,
        id: existing?.id ?? makeUid("SCAT"),
      };
      persistAndSync(
        (prev) => ({
          ...prev,
          supplierCatalog: existing
            ? prev.supplierCatalog.map((c) => (c.id === existing.id ? saved : c))
            : [saved, ...prev.supplierCatalog],
        }),
        {
          entityType: "Supplier",
          entityId: saved.supplierId,
          entityLabel: saved.name,
          action: existing ? "Updated supplier catalog item" : "Added supplier catalog item",
          summary: `${existing ? "Updated" : "Added"} "${saved.name}" ($${saved.dailyRate}/day, Qty ${saved.availableQuantity}).`,
        },
        `Supplier item "${saved.name}" saved.`,
      );
      return { ok: true, data: saved };
    },
    [persistAndSync, state.supplierCatalog],
  );

  const deleteSupplierCatalogItem = useCallback(
    (id: string): ActionResult => {
      persistAndSync(
        (prev) => ({
          ...prev,
          supplierCatalog: prev.supplierCatalog.filter((c) => c.id !== id),
        }),
        undefined,
        "Supplier equipment item removed from catalog (past rental transactions preserved).",
      );
      return { ok: true };
    },
    [persistAndSync],
  );

  const createExternalRental = useCallback(
    (input: {
      supplierId: string;
      catalogItemId?: string;
      projectId: string;
      projectName: string;
      equipmentName: string;
      category?: string;
      brandModel: string;
      quantity: number;
      dailyRate: number;
      receivingDate: string;
      expectedReturnDate: string;
      additionalCharges?: number;
      additionalChargesNote?: string;
      securityDeposit?: number;
      initialPaidAmount?: number;
      initialPaymentMethod?: string;
      initialPaymentRef?: string;
      conditionOnReceive: EquipmentCondition;
      notes?: string;
      alsoAllocateToProject?: boolean;
    }): ActionResult<ExternalRentalTransaction> => {
      const supplier = state.suppliers.find((s) => s.id === input.supplierId);
      if (!supplier) return { ok: false, error: "Please select a registered supplier first." };
      if (!input.projectId) return { ok: false, error: "Please select a CMCS project." };
      if (!input.equipmentName.trim()) return { ok: false, error: "Equipment name is required." };
      if (input.expectedReturnDate < input.receivingDate) {
        return { ok: false, error: "Expected return date cannot be earlier than receiving date." };
      }

      const code = deriveNextSequentialCode(
        "EQR-",
        state.externalRentals.map((r) => r.code),
        3,
      );
      const id = code;
      const today = new Date().toISOString().slice(0, 10);

      const payments: RentalPaymentRecord[] = [];
      if ((input.initialPaidAmount ?? 0) > 0) {
        payments.push({
          id: makeUid("RPAY"),
          rentalId: id,
          paymentDate: today,
          amount: Number(input.initialPaidAmount),
          paymentType: "Rental Payment",
          paymentMethod: input.initialPaymentMethod || "Bank Transfer",
          referenceNumber: input.initialPaymentRef || "",
          notes: "Initial rental payment at booking",
          recordedBy: actorName,
          createdAt: new Date().toISOString(),
        });
      }
      if ((input.securityDeposit ?? 0) > 0) {
        payments.push({
          id: makeUid("RPAY"),
          rentalId: id,
          paymentDate: today,
          amount: Number(input.securityDeposit),
          paymentType: "Security Deposit",
          paymentMethod: input.initialPaymentMethod || "Cash",
          referenceNumber: input.initialPaymentRef ? `DEP-${input.initialPaymentRef}` : "",
          notes: "Refundable security deposit (kept separate from project rental expenses)",
          recordedBy: actorName,
          createdAt: new Date().toISOString(),
        });
      }

      const calc = calculateRentalFinancials({
        quantity: input.quantity,
        dailyRate: input.dailyRate,
        receivingDate: input.receivingDate,
        expectedReturnDate: input.expectedReturnDate,
        additionalCharges: input.additionalCharges ?? 0,
        payments,
      });

      const rental: ExternalRentalTransaction = {
        id,
        code,
        supplierId: supplier.id,
        supplierName: supplier.name,
        catalogItemId: input.catalogItemId,
        projectId: input.projectId,
        projectName: input.projectName,
        equipmentName: input.equipmentName.trim(),
        category: input.category?.trim() ?? "",
        brandModel: input.brandModel.trim(),
        quantity: Math.max(1, input.quantity),
        dailyRate: Math.max(0, input.dailyRate),
        receivingDate: input.receivingDate,
        expectedReturnDate: input.expectedReturnDate,
        durationDays: calc.durationDays,
        baseRentalCost: calc.baseRentalCost,
        additionalCharges: calc.additionalCharges,
        additionalChargesNote: input.additionalChargesNote?.trim() ?? "",
        totalRentalExpense: calc.totalRentalExpense,
        securityDeposit: Math.max(0, Number(input.securityDeposit ?? 0)),
        securityDepositStatus: (input.securityDeposit ?? 0) > 0 ? "Held" : "Not Required",
        amountPaid: calc.amountPaid,
        remainingBalance: calc.remainingBalance,
        paymentStatus: calc.paymentStatus,
        conditionOnReceive: input.conditionOnReceive,
        linkedExpenseId: `EXP-RENT-${code}`,
        notes: input.notes?.trim() ?? "",
        payments,
        createdBy: actorName,
        createdAt: today,
        updatedAt: today,
      };

      const shouldCreateBooking = input.alsoAllocateToProject !== false;
      const newBooking: EquipmentBooking | null = shouldCreateBooking
        ? {
            id: makeUid("BKG"),
            code: deriveNextSequentialCode(
              "BKG-",
              state.bookings.map((b) => b.code),
            ),
            projectId: rental.projectId,
            projectName: rental.projectName,
            allocationType: "External",
            externalRentalId: rental.id,
            itemLabel: `${rental.equipmentName} (${rental.supplierName})`,
            quantity: rental.quantity,
            bookingDate: today,
            collectionDate: rental.receivingDate,
            usageStartDate: rental.receivingDate,
            usageEndDate: rental.expectedReturnDate,
            returnDate: rental.expectedReturnDate,
            status: "In Use",
            notes: `External rental transaction ${rental.code}`,
            createdBy: actorName,
            createdAt: today,
          }
        : null;

      persistAndSync(
        (prev) => ({
          ...prev,
          externalRentals: [rental, ...prev.externalRentals],
          bookings: newBooking ? [newBooking, ...prev.bookings] : prev.bookings,
        }),
        {
          entityType: "ExternalRental",
          entityId: rental.id,
          entityLabel: `${rental.code} • ${rental.equipmentName}`,
          action: "Recorded external rental transaction",
          summary: `Rented ${rental.quantity}× ${rental.equipmentName} from ${rental.supplierName} for ${rental.projectName} ($${rental.totalRentalExpense.toLocaleString()}).`,
        },
        `External rental ${rental.code} created and linked to ${rental.projectName}.`,
      );
      return { ok: true, data: rental };
    },
    [actorName, persistAndSync, state.bookings, state.externalRentals, state.suppliers],
  );

  const updateRentalReturnAndCondition = useCallback(
    (input: {
      rentalId: string;
      actualReturnDate?: string;
      expectedReturnDate?: string;
      conditionOnReturn?: EquipmentCondition;
      additionalCharges?: number;
      additionalChargesNote?: string;
      notes?: string;
    }): ActionResult<ExternalRentalTransaction> => {
      const target = state.externalRentals.find((r) => r.id === input.rentalId);
      if (!target) return { ok: false, error: "Rental transaction not found." };

      const nextExpected = input.expectedReturnDate ?? target.expectedReturnDate;
      const nextActual = input.actualReturnDate ?? target.actualReturnDate;
      if (nextActual && nextActual < target.receivingDate) {
        return { ok: false, error: "Actual return date cannot precede receiving date." };
      }

      const calc = calculateRentalFinancials({
        quantity: target.quantity,
        dailyRate: target.dailyRate,
        receivingDate: target.receivingDate,
        expectedReturnDate: nextExpected,
        actualReturnDate: nextActual,
        additionalCharges: input.additionalCharges ?? target.additionalCharges,
        payments: target.payments,
        initialAmountPaid: target.amountPaid,
      });

      const updated: ExternalRentalTransaction = {
        ...target,
        expectedReturnDate: nextExpected,
        actualReturnDate: nextActual,
        conditionOnReturn: input.conditionOnReturn ?? target.conditionOnReturn,
        additionalCharges: calc.additionalCharges,
        additionalChargesNote: input.additionalChargesNote ?? target.additionalChargesNote,
        durationDays: calc.durationDays,
        baseRentalCost: calc.baseRentalCost,
        totalRentalExpense: calc.totalRentalExpense,
        amountPaid: calc.amountPaid,
        remainingBalance: calc.remainingBalance,
        paymentStatus: calc.paymentStatus,
        notes: input.notes ?? target.notes,
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      persistAndSync(
        (prev) => ({
          ...prev,
          externalRentals: prev.externalRentals.map((r) => (r.id === updated.id ? updated : r)),
          bookings: nextActual
            ? prev.bookings.map((b) =>
                b.externalRentalId === updated.id
                  ? { ...b, status: "Returned", actualReturnedDate: nextActual }
                  : b,
              )
            : prev.bookings,
        }),
        {
          entityType: "ExternalRental",
          entityId: updated.id,
          entityLabel: `${updated.code} • ${updated.equipmentName}`,
          action: "Updated rental return / charges",
          summary: `Updated return/charges for ${updated.code}: ${updated.durationDays} days, total expense $${updated.totalRentalExpense.toLocaleString()}.`,
        },
        `Rental ${updated.code} updated.`,
      );
      return { ok: true, data: updated };
    },
    [persistAndSync, state.externalRentals],
  );

  const recordRentalPayment = useCallback(
    (input: {
      rentalId: string;
      paymentDate: string;
      amount: number;
      paymentType: RentalPaymentType;
      paymentMethod: string;
      referenceNumber?: string;
      receiptName?: string;
      receiptData?: string;
      notes?: string;
    }): ActionResult<ExternalRentalTransaction> => {
      const target = state.externalRentals.find((r) => r.id === input.rentalId);
      if (!target) return { ok: false, error: "Rental transaction not found." };
      if (!input.amount || input.amount <= 0) {
        return { ok: false, error: "Payment amount must be greater than zero." };
      }

      const payment: RentalPaymentRecord = {
        id: makeUid("RPAY"),
        rentalId: target.id,
        paymentDate: input.paymentDate,
        amount: Number(input.amount),
        paymentType: input.paymentType,
        paymentMethod: input.paymentMethod,
        referenceNumber: input.referenceNumber?.trim() ?? "",
        receiptName: input.receiptName,
        receiptData: input.receiptData,
        notes: input.notes?.trim() ?? "",
        recordedBy: actorName,
        createdAt: new Date().toISOString(),
      };

      const nextPayments = [payment, ...target.payments];
      let nextDeposit = target.securityDeposit;
      let nextDepositStatus = target.securityDepositStatus;
      let nextAdditionalCharges = target.additionalCharges;

      if (input.paymentType === "Security Deposit") {
        nextDeposit += Number(input.amount);
        nextDepositStatus = "Held";
      } else if (input.paymentType === "Deposit Refund") {
        nextDepositStatus = "Refunded";
      } else if (input.paymentType === "Additional Charge") {
        nextAdditionalCharges = Math.max(nextAdditionalCharges, 0);
      }

      const calc = calculateRentalFinancials({
        quantity: target.quantity,
        dailyRate: target.dailyRate,
        receivingDate: target.receivingDate,
        expectedReturnDate: target.expectedReturnDate,
        actualReturnDate: target.actualReturnDate,
        additionalCharges: nextAdditionalCharges,
        payments: nextPayments,
      });

      const updated: ExternalRentalTransaction = {
        ...target,
        payments: nextPayments,
        securityDeposit: nextDeposit,
        securityDepositStatus: nextDepositStatus,
        amountPaid: calc.amountPaid,
        remainingBalance: calc.remainingBalance,
        paymentStatus: calc.paymentStatus,
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      persistAndSync(
        (prev) => ({
          ...prev,
          externalRentals: prev.externalRentals.map((r) => (r.id === updated.id ? updated : r)),
        }),
        {
          entityType: "RentalPayment",
          entityId: updated.id,
          entityLabel: `${updated.code} • ${updated.supplierName}`,
          action: `${input.paymentType} recorded`,
          summary: `Recorded ${input.paymentType} of $${payment.amount.toLocaleString()} (${payment.paymentMethod}) on ${updated.code}. Balance: $${updated.remainingBalance.toLocaleString()}.`,
        },
        `Recorded $${payment.amount.toLocaleString()} (${input.paymentType}) for ${updated.code}.`,
      );
      return { ok: true, data: updated };
    },
    [actorName, persistAndSync, state.externalRentals],
  );

  const updateSecurityDepositStatus = useCallback(
    (rentalId: string, status: SecurityDepositStatus, note?: string): ActionResult => {
      const target = state.externalRentals.find((r) => r.id === rentalId);
      if (!target) return { ok: false, error: "Rental not found." };

      persistAndSync(
        (prev) => ({
          ...prev,
          externalRentals: prev.externalRentals.map((r) => {
            if (r.id !== rentalId) return r;
            const today = new Date().toISOString().slice(0, 10);
            let nextPayments = r.payments;
            let nextAmountPaid = r.amountPaid;
            if (status === "Applied to Balance" && r.securityDeposit > 0 && r.securityDepositStatus === "Held") {
              const appliedPayment: RentalPaymentRecord = {
                id: makeUid("RPAY"),
                rentalId: r.id,
                paymentDate: today,
                amount: r.securityDeposit,
                paymentType: "Rental Payment",
                paymentMethod: "Security Deposit Applied",
                referenceNumber: `DEP-APP-${r.code}`,
                notes: note || "Held refundable deposit applied toward outstanding rental balance",
                recordedBy: actorName,
                createdAt: new Date().toISOString(),
              };
              nextPayments = [appliedPayment, ...r.payments];
              nextAmountPaid = r.amountPaid + r.securityDeposit;
            }
            const calc = calculateRentalFinancials({
              quantity: r.quantity,
              dailyRate: r.dailyRate,
              receivingDate: r.receivingDate,
              expectedReturnDate: r.expectedReturnDate,
              actualReturnDate: r.actualReturnDate,
              additionalCharges: r.additionalCharges,
              payments: nextPayments,
              initialAmountPaid: nextAmountPaid,
            });
            return {
              ...r,
              securityDepositStatus: status,
              payments: nextPayments,
              amountPaid: calc.amountPaid,
              remainingBalance: calc.remainingBalance,
              paymentStatus: calc.paymentStatus,
              updatedAt: today,
            };
          }),
        }),
        {
          entityType: "RentalPayment",
          entityId: rentalId,
          entityLabel: `${target.code} • Deposit`,
          action: `Deposit marked ${status}`,
          summary: `Security deposit ($${target.securityDeposit.toLocaleString()}) marked as "${status}" for ${target.code}.`,
        },
        `Security deposit marked as "${status}".`,
      );
      return { ok: true };
    },
    [actorName, persistAndSync, state.externalRentals],
  );

  const removeExternalRental = useCallback(
    (rentalId: string): ActionResult => {
      if (!canManageOperations && !canManageFinancePayments) {
        return {
          ok: false,
          error: "You do not have permission to cancel or remove rental transactions.",
        };
      }
      const target = state.externalRentals.find((r) => r.id === rentalId);
      if (!target) return { ok: false, error: "Rental transaction not found." };

      persistAndSync(
        (prev) => ({
          ...prev,
          externalRentals: prev.externalRentals.filter((r) => r.id !== rentalId),
          bookings: prev.bookings.filter((b) => b.externalRentalId !== rentalId),
        }),
        {
          entityType: "ExternalRental",
          entityId: target.id,
          entityLabel: `${target.code} • ${target.equipmentName}`,
          action: "Cancelled / removed rental transaction",
          summary: `Removed external rental ${target.code} (${target.equipmentName} from ${target.supplierName}) and cleaned up linked booking/expense entries.`,
        },
        `Rental ${target.code} cancelled and removed.`,
      );
      return { ok: true };
    },
    [canManageFinancePayments, canManageOperations, persistAndSync, state.externalRentals],
  );

  const createBooking = useCallback(
    (input: {
      projectId: string;
      projectName: string;
      allocationType: "Internal" | "Kit" | "External";
      internalEquipmentId?: string;
      kitId?: string;
      externalRentalId?: string;
      quantity: number;
      bookingDate: string;
      collectionDate: string;
      usageStartDate: string;
      usageEndDate: string;
      returnDate: string;
      notes?: string;
    }): ActionResult<EquipmentBooking> => {
      if (!input.projectId) return { ok: false, error: "Project selection is required." };
      if (input.usageEndDate < input.usageStartDate) {
        return { ok: false, error: "Usage end date cannot precede usage start date." };
      }

      const availability = checkInternalBookingAvailability({
        allocationType: input.allocationType,
        internalEquipmentId: input.internalEquipmentId,
        kitId: input.kitId,
        requestedQuantity: input.quantity,
        usageStartDate: input.usageStartDate,
        usageEndDate: input.usageEndDate,
        internalEquipment: state.internalEquipment,
        kits: state.kits,
        bookings: state.bookings,
      });

      if (!availability.available) {
        return {
          ok: false,
          error: availability.conflicts[0]?.reason || "Equipment is unavailable for selected dates.",
          conflicts: availability.conflicts,
        };
      }

      let itemLabel = "";
      if (input.allocationType === "Internal") {
        itemLabel =
          state.internalEquipment.find((i) => i.id === input.internalEquipmentId)?.name ??
          "Internal Equipment";
      } else if (input.allocationType === "Kit") {
        itemLabel = state.kits.find((k) => k.id === input.kitId)?.name ?? "Rate Card";
      } else {
        const rent = state.externalRentals.find((r) => r.id === input.externalRentalId);
        itemLabel = rent ? `${rent.equipmentName} (${rent.supplierName})` : "External Rental";
      }

      const code = deriveNextSequentialCode(
        "BKG-",
        state.bookings.map((b) => b.code),
      );
      const booking: EquipmentBooking = {
        id: makeUid("BKG"),
        code,
        projectId: input.projectId,
        projectName: input.projectName,
        allocationType: input.allocationType,
        internalEquipmentId: input.internalEquipmentId,
        kitId: input.kitId,
        externalRentalId: input.externalRentalId,
        itemLabel,
        quantity: Math.max(1, input.quantity),
        bookingDate: input.bookingDate,
        collectionDate: input.collectionDate,
        usageStartDate: input.usageStartDate,
        usageEndDate: input.usageEndDate,
        returnDate: input.returnDate,
        status: "Booked",
        notes: input.notes?.trim() ?? "",
        createdBy: actorName,
        createdAt: new Date().toISOString().slice(0, 10),
      };

      const touchedEquipmentIds = new Set<string>();
      if (input.allocationType === "Internal" && input.internalEquipmentId) {
        touchedEquipmentIds.add(input.internalEquipmentId);
      } else if (input.allocationType === "Kit" && input.kitId) {
        const kit = state.kits.find((k) => k.id === input.kitId);
        kit?.items.forEach((ki) => touchedEquipmentIds.add(ki.internalEquipmentId));
      }

      persistAndSync(
        (prev) => ({
          ...prev,
          bookings: [booking, ...prev.bookings],
          internalEquipment: prev.internalEquipment.map((item) =>
            touchedEquipmentIds.has(item.id) && item.status === "Available"
              ? { ...item, status: "Booked" }
              : item,
          ),
        }),
        {
          entityType: "Booking",
          entityId: booking.id,
          entityLabel: `${booking.code} • ${booking.itemLabel}`,
          action: "Booked equipment for project",
          summary: `Allocated ${booking.quantity}× ${booking.itemLabel} to ${booking.projectName} (${booking.usageStartDate} to ${booking.usageEndDate}).`,
        },
        `Booking ${booking.code} confirmed for ${booking.projectName}.`,
      );
      return { ok: true, data: booking };
    },
    [
      actorName,
      persistAndSync,
      state.bookings,
      state.externalRentals,
      state.internalEquipment,
      state.kits,
    ],
  );

  const updateBookingStatus = useCallback(
    (
      bookingId: string,
      status: EquipmentBookingStatus,
      actualReturnedDate?: string,
    ): ActionResult => {
      const target = state.bookings.find((b) => b.id === bookingId);
      if (!target) return { ok: false, error: "Booking not found." };

      const returnedDate =
        status === "Returned"
          ? actualReturnedDate || new Date().toISOString().slice(0, 10)
          : target.actualReturnedDate;

      persistAndSync(
        (prev) => {
          const nextBookings = prev.bookings.map((b) =>
            b.id === bookingId ? { ...b, status, actualReturnedDate: returnedDate } : b,
          );
          const activeSet = new Set(["Booked", "Collected", "In Use"]);

          const nextInternal = prev.internalEquipment.map((eq) => {
            if (eq.status === "Under Maintenance" || eq.status === "Lost") return eq;
            const stillBooked = nextBookings.some((b) => {
              if (!activeSet.has(b.status)) return false;
              if (b.allocationType === "Internal" && b.internalEquipmentId === eq.id) return true;
              if (b.allocationType === "Kit" && b.kitId) {
                const kit = prev.kits.find((k) => k.id === b.kitId);
                return Boolean(kit?.items.some((ki) => ki.internalEquipmentId === eq.id));
              }
              return false;
            });
            return { ...eq, status: stillBooked ? ("Booked" as const) : ("Available" as const) };
          });

          return {
            ...prev,
            bookings: nextBookings,
            internalEquipment: nextInternal,
          };
        },
        {
          entityType: "Booking",
          entityId: target.id,
          entityLabel: `${target.code} • ${target.itemLabel}`,
          action: `Booking status -> ${status}`,
          summary: `Updated booking ${target.code} status to "${status}".`,
        },
        `Booking ${target.code} marked as ${status}.`,
      );
      return { ok: true };
    },
    [persistAndSync, state.bookings],
  );

  const saveMaintenanceLog = useCallback(
    (
      input: Omit<EquipmentMaintenanceRecord, "id" | "code" | "loggedBy" | "createdAt"> & {
        id?: string;
        code?: string;
      },
    ): ActionResult<EquipmentMaintenanceRecord> => {
      const item = state.internalEquipment.find((i) => i.id === input.internalEquipmentId);
      if (!item) return { ok: false, error: "Select valid internal equipment." };
      if (!input.issueTitle.trim()) return { ok: false, error: "Issue or service description is required." };

      const existing = input.id
        ? state.maintenanceLogs.find((m) => m.id === input.id)
        : undefined;
      const code =
        input.code?.trim() ||
        existing?.code ||
        deriveNextSequentialCode(
          "MNT-",
          state.maintenanceLogs.map((m) => m.code),
        );
      const saved: EquipmentMaintenanceRecord = {
        ...input,
        id: existing?.id ?? makeUid("MNT"),
        code,
        equipmentName: item.name,
        loggedBy: actorName,
        createdAt: existing?.createdAt ?? new Date().toISOString().slice(0, 10),
      };

      persistAndSync(
        (prev) => ({
          ...prev,
          maintenanceLogs: existing
            ? prev.maintenanceLogs.map((m) => (m.id === existing.id ? saved : m))
            : [saved, ...prev.maintenanceLogs],
          internalEquipment: prev.internalEquipment.map((eq) => {
            if (eq.id !== item.id) return eq;
            if (saved.status === "In Progress") {
              return { ...eq, status: "Under Maintenance" };
            }
            return eq;
          }),
        }),
        {
          entityType: "Maintenance",
          entityId: saved.id,
          entityLabel: `${saved.code} • ${item.name}`,
          action: existing ? "Updated maintenance log" : "Logged maintenance/repair",
          summary: `${saved.maintenanceType} "${saved.issueTitle}" for ${item.name} ($${saved.cost.toLocaleString()}, ${saved.status}).`,
        },
        `Maintenance record ${saved.code} saved for ${item.name}.`,
      );
      return { ok: true, data: saved };
    },
    [actorName, persistAndSync, state.internalEquipment, state.maintenanceLogs],
  );

  const completeMaintenanceLog = useCallback(
    (maintenanceId: string, completionDate: string, notes?: string): ActionResult => {
      const target = state.maintenanceLogs.find((m) => m.id === maintenanceId);
      if (!target) return { ok: false, error: "Maintenance record not found." };

      persistAndSync(
        (prev) => {
          const nextLogs = prev.maintenanceLogs.map((m) =>
            m.id === maintenanceId
              ? {
                  ...m,
                  status: "Completed" as const,
                  completionDate,
                  notes: notes ? `${m.notes ? `${m.notes}\n` : ""}${notes}` : m.notes,
                }
              : m,
          );
          const stillInMaintenance = nextLogs.some(
            (m) =>
              m.internalEquipmentId === target.internalEquipmentId &&
              m.status === "In Progress",
          );
          return {
            ...prev,
            maintenanceLogs: nextLogs,
            internalEquipment: prev.internalEquipment.map((eq) =>
              eq.id === target.internalEquipmentId && !stillInMaintenance
                ? { ...eq, status: "Available" }
                : eq,
            ),
          };
        },
        {
          entityType: "Maintenance",
          entityId: target.id,
          entityLabel: `${target.code} • ${target.equipmentName}`,
          action: "Completed maintenance",
          summary: `Completed service ${target.code} on ${target.equipmentName}; item returned to Available pool.`,
        },
        `Service ${target.code} completed; ${target.equipmentName} marked Available.`,
      );
      return { ok: true };
    },
    [persistAndSync, state.maintenanceLogs],
  );

  const value = useMemo<EquipmentContextValue>(
    () => ({
      state,
      role,
      actorName,
      canManageOperations,
      canManageFinancePayments,
      canViewOnly,
      refreshWorkspace,
      createCategory,
      renameCategory,
      deleteCategory,
      saveInternalEquipment,
      deleteInternalEquipment,
      saveObVanDetails,
      addObVanInstalledItem,
      updateObVanInstalledItem,
      removeObVanInstalledItem,
      saveKit,
      deleteKit,
      saveSupplier,
      deleteSupplier,
      saveSupplierCatalogItem,
      deleteSupplierCatalogItem,
      createExternalRental,
      updateRentalReturnAndCondition,
      recordRentalPayment,
      updateSecurityDepositStatus,
      removeExternalRental,
      createBooking,
      updateBookingStatus,
      saveMaintenanceLog,
      completeMaintenanceLog,
    }),
    [
      actorName,
      addObVanInstalledItem,
      canManageFinancePayments,
      canManageOperations,
      canViewOnly,
      refreshWorkspace,
      completeMaintenanceLog,
      createBooking,
      createCategory,
      createExternalRental,
      deleteCategory,
      deleteInternalEquipment,
      deleteKit,
      deleteSupplier,
      deleteSupplierCatalogItem,
      recordRentalPayment,
      removeExternalRental,
      removeObVanInstalledItem,
      renameCategory,
      role,
      saveInternalEquipment,
      saveKit,
      saveMaintenanceLog,
      saveObVanDetails,
      saveSupplier,
      saveSupplierCatalogItem,
      state,
      updateBookingStatus,
      updateObVanInstalledItem,
      updateRentalReturnAndCondition,
      updateSecurityDepositStatus,
    ],
  );

  return <EquipmentContext.Provider value={value}>{children}</EquipmentContext.Provider>;
}

export function useEquipmentWorkspace() {
  const ctx = useContext(EquipmentContext);
  if (!ctx) {
    throw new Error("useEquipmentWorkspace must be used within an EquipmentProvider");
  }
  return ctx;
}
