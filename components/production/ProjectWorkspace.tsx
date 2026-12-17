"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clapperboard,
  ClipboardList,
  Copy,
  DollarSign,
  Info,
  Mail,
  MapPin,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react";
import {
  Client,
  FlexibleCostItem,
  Project,
  Quotation,
  RateCardTemplate,
  Role,
  User,
} from "../../lib/types";
import {
  CatalogResourceOption,
  ProjectBookingStatus,
  ProjectCurrency,
  ProjectRecordBundle,
  ProjectResourceAllocation,
  ProjectResourceType,
  ProjectUnitType,
  ResourceConflictItem,
} from "../../lib/project-types";
import {
  calculateProjectFinancials,
  computeAllocationLineTotals,
  normalizeFlexibleCostItems,
  round2,
} from "../../lib/project-logic";
import { FlexibleCostSection } from "./FlexibleCostSection";
import { users as systemUsers } from "../../lib/dummy-data/mock-data";
import { rateKey } from "../../lib/rate-cards";
import { useCrewWorkspace } from "../../lib/context/CrewContext";
import { useEquipmentWorkspace } from "../../lib/context/EquipmentContext";
import { safeParseJson } from "../../lib/safe-json";

type SectionId = "info" | "allocation" | "schedule" | "financial";

export interface ProjectWorkspaceSubmitResult {
  ok: boolean;
  error?: string;
  conflicts?: ResourceConflictItem[];
  bundle?: ProjectRecordBundle;
}

export interface ProjectWorkspaceProps {
  projects: Project[];
  clients?: Client[];
  user: User;
  role?: Role;
  project?: Project;
  quotation?: Quotation;
  existingAllocations?: ProjectResourceAllocation[];
  resourceCatalog?: CatalogResourceOption[];
  rateCardTemplates?: RateCardTemplate[];
  onBack: () => void;
  onNotify: (message: string) => void;
  onCreateClient?: (client: Omit<Client, "id" | "createdAt">) => Promise<Client | null> | Client | null;
  onSaveProjectBundle?: (
    payload: Record<string, unknown>,
    mode: "save_draft" | "submit" | "update",
  ) => Promise<ProjectWorkspaceSubmitResult>;
  onDeleteProject?: (projectId: string) => Promise<{ ok: boolean; error?: string }>;
  onRefreshResources?: () => Promise<void>;
}

const SECTION_META: Array<{ id: SectionId; step: string; label: string }> = [
  { id: "info", step: "01", label: "Project Information" },
  { id: "allocation", step: "02", label: "Resource Allocation" },
  { id: "schedule", step: "03", label: "Resource Schedule" },
  { id: "financial", step: "04", label: "Financial Estimate" },
];

const CATEGORIES = [
  "Production",
  "Documentary",
  "Commercial",
  "Broadcast",
  "Corporate",
  "Event Coverage",
];

const UNITS: ProjectUnitType[] = [
  "Per Day",
  "Per Hour",
  "Per Project",
  "Per Package",
  "Per Minute",
  "Custom",
];

function formatMoney(amount: number, currency: ProjectCurrency): string {
  const num = Number.isFinite(amount) ? amount : 0;
  if (currency === "AFN") {
    return `AFN ${Math.round(num).toLocaleString("en-US")}`;
  }
  return `$${num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function sourceDisplayLabel(source: CatalogResourceOption["resourceSource"]): string {
  switch (source) {
    case "InternalEmployee":
      return "Internal Employee";
    case "CrewStaff":
      return "Freelancer / External Crew";
    case "InternalEquipment":
      return "Internal Fleet";
    case "EquipmentKit":
      return "Equipment Kit";
    case "SupplierCatalog":
      return "Supplier Rental";
    case "ChinarService":
      return "Chinar Service";
  }
}

function rateCardKeyForResource(item: CatalogResourceOption): string | null {
  if (item.resourceSource === "InternalEquipment") {
    return rateKey("Equipment", item.resourceId);
  }
  if (item.resourceSource === "CrewStaff" || item.resourceSource === "InternalEmployee") {
    return rateKey("Staff", item.resourceId);
  }
  return null;
}

function addDaysIso(isoDate: string, days: number): string {
  const ts = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(ts)) return isoDate;
  return new Date(ts + days * 86400000).toISOString().slice(0, 10);
}

export function ProjectWorkspace({
  projects,
  clients: externalClients,
  user,
  role = "hoo",
  project: existingProject,
  quotation: existingQuotation,
  existingAllocations,
  resourceCatalog: externalCatalog,
  rateCardTemplates = [],
  onBack,
  onNotify,
  onCreateClient,
  onSaveProjectBundle,
  onDeleteProject,
  onRefreshResources,
}: ProjectWorkspaceProps) {
  const { staff: crewStaff } = useCrewWorkspace();
  const { state: equipmentState } = useEquipmentWorkspace();
  const [liveClients, setLiveClients] = useState<Client[]>(externalClients ?? []);
  useEffect(() => {
    if (externalClients && externalClients.length > 0) {
      setLiveClients(externalClients);
    }
  }, [externalClients]);
  const clients = liveClients;

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const defaultEnd = useMemo(() => addDaysIso(today, 4), [today]);

  const isEditing = Boolean(existingProject?.id);
  const [projectId, setProjectId] = useState<string>(existingProject?.id ?? "");
  const [activeSection, setActiveSection] = useState<SectionId>("info");

  // Resolve initial CRM client match
  const initialClient = useMemo(() => {
    if (!clients.length) return undefined;
    if (existingProject?.clientId) {
      const byId = clients.find((c) => c.id === existingProject.clientId);
      if (byId) return byId;
    }
    if (existingProject?.client) {
      const byName = clients.find(
        (c) => c.name.toLowerCase() === existingProject.client.toLowerCase(),
      );
      if (byName) return byName;
    }
    return clients[0];
  }, [clients, existingProject]);

  // Section 1: Project Information state
  const [clientId, setClientId] = useState<string>(initialClient?.id ?? "");
  const [clientName, setClientName] = useState<string>(
    existingProject?.client ?? initialClient?.name ?? "",
  );
  const [clientContactPerson, setClientContactPerson] = useState<string>(
    existingProject?.clientContactPerson ?? initialClient?.contactPerson ?? "",
  );
  const [clientPhone, setClientPhone] = useState<string>(
    existingProject?.clientPhone ?? initialClient?.phone ?? "",
  );
  const [clientEmail, setClientEmail] = useState<string>(
    existingProject?.clientEmail ?? initialClient?.email ?? "",
  );
  const [clientAddress, setClientAddress] = useState<string>(
    existingProject?.clientAddress ?? initialClient?.address ?? "",
  );

  const [title, setTitle] = useState<string>(
    existingProject?.name ?? existingQuotation?.project ?? "",
  );
  const [owner, setOwner] = useState<string>(existingProject?.owner ?? user.name);
  const [category, setCategory] = useState<string>(
    existingProject?.category ?? existingProject?.department ?? "Production",
  );
  const [tvProgram, setTvProgram] = useState<string>(existingProject?.tvProgram ?? "");
  const [version, setVersion] = useState<string>(existingProject?.version ?? "V1");
  const [validity, setValidity] = useState<string>(
    existingProject?.validity ?? existingQuotation?.validity ?? "One Month",
  );
  const [country, setCountry] = useState<string>(existingProject?.country ?? "Afghanistan");
  const [city, setCity] = useState<string>(existingProject?.city ?? "Kabul");
  const [startDate, setStartDate] = useState<string>(existingProject?.start ?? today);
  const [endDate, setEndDate] = useState<string>(existingProject?.end ?? defaultEnd);
  const [description, setDescription] = useState<string>(existingProject?.description ?? "");
  const [executionStatus, setExecutionStatus] = useState<
    "Upcoming" | "In Progress" | "Completed"
  >(
    existingProject?.progressStatus ??
      (existingProject?.status === "Rejected" ? "Upcoming" : existingProject?.status) ??
      "Upcoming",
  );

  // Quick Add CRM Client state
  const [showQuickClient, setShowQuickClient] = useState(false);
  const [quickClientForm, setQuickClientForm] = useState({
    name: "",
    contactPerson: "",
    phone: "",
    email: "",
    address: "",
    type: "Company" as Client["type"],
  });

  // Section 2: Resource Allocation state
  const [allocations, setAllocations] = useState<ProjectResourceAllocation[]>(() => {
    if (existingAllocations && existingAllocations.length > 0) {
      return existingAllocations;
    }
    if (existingQuotation?.items && existingQuotation.items.length > 0 && existingProject) {
      return existingQuotation.items.map((item, idx) => ({
        id: item.id || `LINE-INIT-${idx}`,
        allocationCode: `PAL-${String(idx + 1).padStart(4, "0")}`,
        projectId: existingProject.id,
        resourceType:
          item.subcategory === "Staff"
            ? "Staff"
            : item.subcategory === "Services"
              ? "Services"
              : "Equipment",
        resourceSource:
          item.subcategory === "Staff"
            ? "CrewStaff"
            : item.subcategory === "Services"
              ? "ChinarService"
              : "InternalEquipment",
        resourceId: item.itemNo || item.id,
        resourceLabel: item.description,
        assignedFunction: item.category || "Production",
        quantity: Math.max(1, item.quantity || 1),
        unitType: item.days > 1 ? "Per Day" : "Per Project",
        startDateTime: `${existingProject.start || today}T08:00`,
        endDateTime: `${existingProject.end || defaultEnd}T17:00`,
        originalCurrency: existingProject.currency ?? "USD",
        costRate: round2(item.unitPrice * 0.72),
        sellingRate: round2(item.unitPrice),
        exchangeRate: existingProject.exchangeRate ?? 70,
        discountPercent: 0,
        taxPercent: item.taxRate ?? 0,
        totalCost: round2(item.unitPrice * 0.72 * (item.quantity || 1) * (item.days || 1)),
        totalSelling: round2(item.unitPrice * (item.quantity || 1) * (item.days || 1)),
        bookingStatus:
          existingProject.approvalStatus === "Approved"
            ? "Confirmed"
            : existingProject.approvalStatus === "Under Review"
              ? "Provisional"
              : "Draft",
        notes: "",
        createdAt: today,
        updatedAt: today,
      }));
    }
    return [];
  });

  const [liveCatalog, setLiveCatalog] = useState<CatalogResourceOption[]>(externalCatalog ?? []);
  const [resourceTab, setResourceTab] = useState<ProjectResourceType>("Staff");
  const [sourceFilter, setSourceFilter] = useState<string>("All");
  const [catalogSearch, setCatalogSearch] = useState<string>("");
  const [selectedRateCardId, setSelectedRateCardId] = useState<string>("");

  // Section 4: Financial Estimate state
  const [currency, setCurrency] = useState<ProjectCurrency>(existingProject?.currency ?? "USD");
  const [exchangeRate, setExchangeRate] = useState<number>(existingProject?.exchangeRate ?? 70);
  const [discountPercent, setDiscountPercent] = useState<number>(
    existingProject?.discountPercent ?? existingQuotation?.discount ?? 0,
  );
  const [additionalFees, setAdditionalFees] = useState<number>(
    existingProject?.additionalFees ?? 0,
  );
  const [taxPercent, setTaxPercent] = useState<number>(
    existingProject?.taxPercent ?? existingQuotation?.taxRate ?? 0,
  );
  const [copyrightsCost, setCopyrightsCost] = useState<number>(
    existingProject?.additionalCopyrightsCost ?? 0,
  );
  const [copyrightsSelling, setCopyrightsSelling] = useState<number>(
    existingProject?.additionalCopyrightsSelling ?? existingQuotation?.mediaRights ?? 0,
  );
  const [suppliesCost, setSuppliesCost] = useState<number>(
    existingProject?.additionalSuppliesCost ?? 0,
  );
  const [suppliesSelling, setSuppliesSelling] = useState<number>(
    existingProject?.additionalSuppliesSelling ?? 0,
  );
  const [paymentTerms, setPaymentTerms] = useState<string>(
    existingProject?.paymentTerms ?? existingQuotation?.paymentTerm ?? "30 days",
  );
  const [internalNotes, setInternalNotes] = useState<string>(
    existingProject?.internalNotes ?? "",
  );
  const [financialNotes, setFinancialNotes] = useState<string>(
    existingProject?.financialNotes ?? existingQuotation?.notes ?? "",
  );
  const [specialInstructions, setSpecialInstructions] = useState<string>(
    existingProject?.specialInstructions ?? "",
  );
  const [restDays, setRestDays] = useState<number>(existingProject?.restDays ?? 0);
  const [internalEquipmentRestPercent, setInternalEquipmentRestPercent] = useState<number>(
    existingProject?.internalEquipmentRestPercent ?? 0,
  );
  const [externalEquipmentRestPercent, setExternalEquipmentRestPercent] = useState<number>(
    existingProject?.externalEquipmentRestPercent ?? 0,
  );
  const [internalEmployeesRestPercent, setInternalEmployeesRestPercent] = useState<number>(
    existingProject?.internalEmployeesRestPercent ?? 0,
  );
  const [externalStaffRestPercent, setExternalStaffRestPercent] = useState<number>(
    existingProject?.externalStaffRestPercent ?? 0,
  );
  const [logisticsCosts, setLogisticsCosts] = useState<FlexibleCostItem[]>(() =>
    normalizeFlexibleCostItems(
      existingProject?.logisticsCosts?.length
        ? existingProject.logisticsCosts
        : existingQuotation?.logisticsCosts,
    ),
  );
  const [additionalCosts, setAdditionalCosts] = useState<FlexibleCostItem[]>(() =>
    normalizeFlexibleCostItems(
      existingProject?.additionalCosts?.length
        ? existingProject.additionalCosts
        : existingQuotation?.additionalCosts,
    ),
  );

  // Availability & submission feedback
  const [conflicts, setConflicts] = useState<ResourceConflictItem[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busyAction, setBusyAction] = useState<
    null | "check" | "draft" | "submit" | "delete"
  >(null);
  const [errorBanner, setErrorBanner] = useState<string>("");

  // Refresh live catalog & clients from /api/projects so newly created Crew/Equipment/Services/Clients are synced
  useEffect(() => {
    const needCatalog = !externalCatalog || externalCatalog.length === 0;
    const needClients = !externalClients || externalClients.length === 0;
    if (!needCatalog && !needClients) {
      if (externalCatalog) setLiveCatalog(externalCatalog);
      return;
    }
    let active = true;
    fetch("/api/projects", { cache: "no-store" })
      .then((res) =>
        res.ok
          ? safeParseJson<{
              success?: boolean;
              data?: { resourceCatalog?: CatalogResourceOption[]; clients?: Client[] };
            }>(res)
          : null,
      )
      .then((json) => {
        if (!active || !json?.success || !json.data) return;
        if (needCatalog && json.data.resourceCatalog) {
          setLiveCatalog(json.data.resourceCatalog);
        }
        if (needClients && json.data.clients) {
          setLiveClients(json.data.clients);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [externalCatalog, externalClients]);

  // Merge client-side context updates (if user just added Staff/Equipment right before opening Projects)
  const mergedCatalog = useMemo<CatalogResourceOption[]>(() => {
    const byKey = new Map<string, CatalogResourceOption>();
    for (const item of liveCatalog) {
      byKey.set(`${item.resourceSource}:${item.resourceId}`, item);
    }

    // Ensure latest CrewContext records are represented
    for (const member of crewStaff) {
      const key = `CrewStaff:${member.id}`;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          resourceType: "Staff",
          resourceSource: "CrewStaff",
          resourceId: member.id,
          code: member.staffCode,
          name: member.fullName,
          assignedFunction: member.designation || member.staffType,
          subtitle: `${member.staffType} · ${member.city || "Kabul"}`,
          capacityQty: 1,
          statusLabel:
            member.recordStatus !== "Active" ? "Inactive" : member.availabilityStatus,
          isSelectable:
            member.recordStatus === "Active" && member.availabilityStatus === "Available",
          defaultUnit: "Per Day",
          defaultCurrency: "AFN",
          defaultCostRate: 5000,
          defaultSellingRate: 7000,
        });
      }
    }

    // Ensure latest EquipmentContext internal equipment, kits, & supplier catalog are represented
    for (const eq of equipmentState.internalEquipment) {
      const key = `InternalEquipment:${eq.id}`;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          resourceType: "Equipment",
          resourceSource: "InternalEquipment",
          resourceId: eq.id,
          code: eq.code,
          name: eq.name,
          assignedFunction: eq.category || eq.functions[0] || "Production Equipment",
          subtitle: `Internal Fleet · ${eq.brand} ${eq.model} · Stock ${eq.quantity}`,
          capacityQty: eq.quantity,
          statusLabel: eq.status,
          isSelectable: eq.status !== "Under Maintenance" && eq.status !== "Lost",
          defaultUnit: "Per Day",
          defaultCurrency: eq.currency === "AFN" ? "AFN" : "USD",
          defaultCostRate: Math.max(35, Math.round((eq.initialValue || 1500) * 0.015)),
          defaultSellingRate: Math.max(65, Math.round((eq.initialValue || 1500) * 0.025)),
        });
      }
    }

    return Array.from(byKey.values());
  }, [crewStaff, equipmentState.internalEquipment, liveCatalog]);

  const activeRateCard = useMemo(
    () => rateCardTemplates.find((t) => t.id === selectedRateCardId) ?? null,
    [rateCardTemplates, selectedRateCardId],
  );

  // Sync Client details automatically when selecting from CRM dropdown
  const handleSelectClient = useCallback(
    (nextClientId: string) => {
      setClientId(nextClientId);
      const found = clients.find((c) => c.id === nextClientId);
      if (found) {
        setClientName(found.name);
        setClientContactPerson(found.contactPerson || "");
        setClientPhone(found.phone || "");
        setClientEmail(found.email || "");
        setClientAddress(found.address || "");
      }
    },
    [clients],
  );

  const selectedClientRecord = useMemo(
    () => clients.find((c) => c.id === clientId),
    [clients, clientId],
  );

  // Internal employees + user roster for Production Manager dropdown
  const productionManagers = useMemo(() => {
    const names = new Set<string>([
      user.name,
      ...Object.values(systemUsers).map((u) => u.name),
      ...projects.map((p) => p.owner),
    ]);
    return Array.from(names).filter(Boolean);
  }, [projects, user.name]);

  const sourceFilterOptions = useMemo(() => {
    const items = mergedCatalog.filter((c) => c.resourceType === resourceTab);
    const sources = Array.from(new Set(items.map((c) => sourceDisplayLabel(c.resourceSource))));
    return ["All", ...sources];
  }, [mergedCatalog, resourceTab]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return mergedCatalog.filter((item) => {
      if (item.resourceType !== resourceTab) return false;
      if (sourceFilter !== "All" && sourceDisplayLabel(item.resourceSource) !== sourceFilter) {
        return false;
      }
      if (!q) return true;
      return `${item.name} ${item.code} ${item.assignedFunction} ${item.subtitle} ${item.supplierName ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [catalogSearch, mergedCatalog, resourceTab, sourceFilter]);

  const handleAddResource = useCallback(
    (option: CatalogResourceOption) => {
      if (!option.isSelectable) {
        onNotify(`${option.name} is currently ${option.statusLabel} and cannot be booked.`);
        return;
      }
      const sDate = startDate || today;
      const eDate = endDate && endDate >= sDate ? endDate : sDate;

      let costRate = option.defaultCostRate;
      let sellingRate = option.defaultSellingRate;
      let unitType: ProjectUnitType = option.defaultUnit;
      let originalCurrency: ProjectCurrency = option.defaultCurrency;

      // Apply Rate Card template rates if selected and matching
      if (activeRateCard) {
        const key = rateCardKeyForResource(option);
        const tplRate = key ? activeRateCard.rates[key] : undefined;
        if (tplRate) {
          costRate = tplRate.cost;
          sellingRate = tplRate.selling;
          unitType = tplRate.unit;
          originalCurrency = tplRate.currency;
        }
      }

      const draftLine: ProjectResourceAllocation = {
        id: `PAL-NEW-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        allocationCode: `PAL-${String(allocations.length + 1).padStart(4, "0")}`,
        projectId: projectId || "NEW",
        resourceType: option.resourceType,
        resourceSource: option.resourceSource,
        resourceId: option.resourceId,
        resourceLabel: option.name,
        supplierId: option.supplierId,
        supplierName: option.supplierName,
        assignedFunction: option.assignedFunction || option.resourceType,
        quantity: 1,
        unitType,
        startDateTime: `${sDate}T08:00`,
        endDateTime: `${eDate}T17:00`,
        originalCurrency,
        costRate,
        sellingRate,
        exchangeRate,
        discountPercent: 0,
        taxPercent: 0,
        totalCost: 0,
        totalSelling: 0,
        bookingStatus:
          existingProject?.approvalStatus === "Approved"
            ? "Confirmed"
            : existingProject?.approvalStatus === "Under Review"
              ? "Provisional"
              : "Draft",
        notes: "",
        createdAt: today,
        updatedAt: today,
      };

      const totals = computeAllocationLineTotals(draftLine, originalCurrency, exchangeRate);
      draftLine.totalCost = totals.lineCostOriginal;
      draftLine.totalSelling = totals.lineSellingOriginal;

      setAllocations((prev) => [...prev, draftLine]);
      setConflicts([]);
      setErrorBanner("");
    },
    [
      activeRateCard,
      allocations.length,
      endDate,
      exchangeRate,
      existingProject?.approvalStatus,
      onNotify,
      projectId,
      startDate,
      today,
    ],
  );

  const handleUpdateAllocation = useCallback(
    (lineId: string, patch: Partial<ProjectResourceAllocation>) => {
      setAllocations((prev) =>
        prev.map((line) => {
          if (line.id !== lineId) return line;
          const next = { ...line, ...patch, updatedAt: today };
          if (next.resourceType === "Staff" || next.resourceType === "Services") {
            next.quantity = 1;
          } else {
            next.quantity = Math.max(1, Number(next.quantity) || 1);
          }
          const totals = computeAllocationLineTotals(next, next.originalCurrency, exchangeRate);
          next.totalCost = totals.lineCostOriginal;
          next.totalSelling = totals.lineSellingOriginal;
          return next;
        }),
      );
      setConflicts([]);
      setErrorBanner("");
    },
    [exchangeRate, today],
  );

  const handleRemoveAllocation = useCallback((lineId: string) => {
    setAllocations((prev) => prev.filter((a) => a.id !== lineId));
    setConflicts((prev) => prev.filter((c) => c.allocationId !== lineId));
  }, []);

  const syncDatesToAllocations = useCallback(() => {
    if (!startDate || !endDate || endDate < startDate) {
      onNotify("Enter valid project start and end dates first.");
      return;
    }
    setAllocations((prev) =>
      prev.map((line) => {
        const next = {
          ...line,
          startDateTime: `${startDate}T08:00`,
          endDateTime: `${endDate}T17:00`,
          updatedAt: today,
        };
        const totals = computeAllocationLineTotals(next, next.originalCurrency, exchangeRate);
        next.totalCost = totals.lineCostOriginal;
        next.totalSelling = totals.lineSellingOriginal;
        return next;
      }),
    );
    onNotify("Synced project dates across all allocated resources.");
  }, [endDate, exchangeRate, onNotify, startDate, today]);

  const applyRateCardToExisting = useCallback(
    (templateId: string) => {
      setSelectedRateCardId(templateId);
      const tpl = rateCardTemplates.find((t) => t.id === templateId);
      if (!tpl) return;
      let applied = 0;
      setAllocations((prev) =>
        prev.map((line) => {
          const opt = mergedCatalog.find(
            (c) => c.resourceSource === line.resourceSource && c.resourceId === line.resourceId,
          );
          const key = opt ? rateCardKeyForResource(opt) : null;
          const rate = key ? tpl.rates[key] : undefined;
          if (!rate) return line;
          applied += 1;
          const next: ProjectResourceAllocation = {
            ...line,
            costRate: rate.cost,
            sellingRate: rate.selling,
            unitType: rate.unit,
            originalCurrency: rate.currency,
          };
          const totals = computeAllocationLineTotals(next, next.originalCurrency, exchangeRate);
          next.totalCost = totals.lineCostOriginal;
          next.totalSelling = totals.lineSellingOriginal;
          return next;
        }),
      );
      if (applied > 0) {
        onNotify(`Applied "${tpl.name}" rates to ${applied} matching allocation(s).`);
      }
    },
    [exchangeRate, mergedCatalog, onNotify, rateCardTemplates],
  );

  // Live financial calculation (pure domain function — matches backend 1:1)
  const financials = useMemo(
    () =>
      calculateProjectFinancials({
        allocations,
        currency,
        exchangeRate,
        discountPercent,
        additionalFees,
        taxPercent,
        additionalCopyrightsCost: copyrightsCost,
        additionalCopyrightsSelling: copyrightsSelling,
        additionalSuppliesCost: suppliesCost,
        additionalSuppliesSelling: suppliesSelling,
        restPeriod: {
          restDays,
          internalEquipmentRestPercent,
          externalEquipmentRestPercent,
          internalEmployeesRestPercent,
          externalStaffRestPercent,
        },
        logisticsCosts,
        additionalCosts,
      }),
    [
      additionalCosts,
      additionalFees,
      allocations,
      copyrightsCost,
      copyrightsSelling,
      currency,
      discountPercent,
      exchangeRate,
      externalEquipmentRestPercent,
      externalStaffRestPercent,
      internalEmployeesRestPercent,
      internalEquipmentRestPercent,
      logisticsCosts,
      restDays,
      suppliesCost,
      suppliesSelling,
      taxPercent,
    ],
  );

  // Build Gantt schedule timeline boundaries
  const scheduleBounds = useMemo(() => {
    const dates: string[] = [];
    if (startDate) dates.push(startDate);
    if (endDate) dates.push(endDate);
    allocations.forEach((a) => {
      const s = a.startDateTime.slice(0, 10);
      const e = a.endDateTime.slice(0, 10);
      if (s) dates.push(s);
      if (e) dates.push(e);
    });
    dates.sort();
    const minDate = dates[0] || today;
    const maxDate = dates[dates.length - 1] || defaultEnd;
    const minTs = Date.parse(`${minDate}T00:00:00Z`);
    const maxTs = Date.parse(`${maxDate}T00:00:00Z`);
    const totalDays = Math.max(1, Math.round((maxTs - minTs) / 86400000) + 1);
    const ticks = Array.from({ length: Math.min(totalDays, 12) }, (_, idx) => {
      const step = Math.round((idx * Math.max(1, totalDays - 1)) / Math.max(1, Math.min(totalDays, 12) - 1));
      return addDaysIso(minDate, step);
    });
    return { minDate, maxDate, minTs, totalDays, ticks };
  }, [allocations, defaultEnd, endDate, startDate, today]);

  const conflictingAllocationIds = useMemo(
    () => new Set(conflicts.map((c) => c.allocationId).filter(Boolean)),
    [conflicts],
  );

  const buildPayload = useCallback(
    (action: "save_draft" | "submit" | "update" | "check_availability") => ({
      action,
      id: projectId || undefined,
      name: title.trim(),
      clientId: clientId || undefined,
      client: clientName.trim() || selectedClientRecord?.name || "Walk-in Client",
      clientContactPerson: clientContactPerson.trim(),
      clientPhone: clientPhone.trim(),
      clientEmail: clientEmail.trim(),
      clientAddress: clientAddress.trim(),
      owner: owner.trim() || user.name,
      department: "Production",
      category,
      description: description.trim(),
      tvProgram: tvProgram.trim(),
      version: version.trim() || "V1",
      validity: validity.trim() || "One Month",
      country: country.trim() || "Afghanistan",
      city: city.trim() || "Kabul",
      start: startDate,
      end: endDate,
      status: executionStatus,
      currency,
      exchangeRate: Math.max(1, Number(exchangeRate) || 70),
      discountPercent: Math.min(100, Math.max(0, Number(discountPercent) || 0)),
      additionalFees: Math.max(0, Number(additionalFees) || 0),
      taxPercent: Math.max(0, Number(taxPercent) || 0),
      additionalCopyrightsCost: Math.max(0, Number(copyrightsCost) || 0),
      additionalCopyrightsSelling: Math.max(0, Number(copyrightsSelling) || 0),
      additionalSuppliesCost: Math.max(0, Number(suppliesCost) || 0),
      additionalSuppliesSelling: Math.max(0, Number(suppliesSelling) || 0),
      paymentTerms: paymentTerms.trim() || "30 days",
      internalNotes: internalNotes.trim(),
      financialNotes: financialNotes.trim(),
      specialInstructions: specialInstructions.trim(),
      restDays: Math.max(0, Math.floor(Number(restDays) || 0)),
      internalEquipmentRestPercent: Math.min(100, Math.max(0, Number(internalEquipmentRestPercent) || 0)),
      externalEquipmentRestPercent: Math.min(100, Math.max(0, Number(externalEquipmentRestPercent) || 0)),
      internalEmployeesRestPercent: Math.min(100, Math.max(0, Number(internalEmployeesRestPercent) || 0)),
      externalStaffRestPercent: Math.min(100, Math.max(0, Number(externalStaffRestPercent) || 0)),
      logisticsCosts: logisticsCosts.map((item) => ({
        id: item.id,
        name: item.name.trim(),
        cost: round2(Math.max(0, Number(item.cost) || 0)),
      })),
      additionalCosts: additionalCosts.map((item) => ({
        id: item.id,
        name: item.name.trim(),
        cost: round2(Math.max(0, Number(item.cost) || 0)),
      })),
      quotationId: existingProject?.quotationId ?? existingQuotation?.id,
      allocations: allocations.map((a) => ({
        id: a.id.startsWith("PAL-NEW-") ? undefined : a.id,
        resourceType: a.resourceType,
        resourceSource: a.resourceSource,
        resourceId: a.resourceId,
        resourceLabel: a.resourceLabel,
        supplierId: a.supplierId,
        supplierName: a.supplierName,
        assignedFunction: a.assignedFunction || a.resourceType,
        quantity: a.quantity,
        unitType: a.unitType,
        startDateTime: a.startDateTime,
        endDateTime: a.endDateTime,
        originalCurrency: a.originalCurrency,
        costRate: a.costRate,
        sellingRate: a.sellingRate,
        exchangeRate: exchangeRate,
        discountPercent: a.discountPercent,
        taxPercent: a.taxPercent,
        notes: a.notes,
        linkedCrewAllocationId: a.linkedCrewAllocationId,
        linkedEquipmentBookingId: a.linkedEquipmentBookingId,
        linkedServiceAllocationId: a.linkedServiceAllocationId,
      })),
    }),
    [
      additionalFees,
      allocations,
      category,
      city,
      clientAddress,
      clientContactPerson,
      clientEmail,
      clientId,
      clientName,
      clientPhone,
      copyrightsCost,
      copyrightsSelling,
      country,
      currency,
      description,
      discountPercent,
      endDate,
      exchangeRate,
      executionStatus,
      existingProject?.quotationId,
      existingQuotation?.id,
      externalEquipmentRestPercent,
      externalStaffRestPercent,
      financialNotes,
      internalEmployeesRestPercent,
      internalEquipmentRestPercent,
      internalNotes,
      logisticsCosts,
      additionalCosts,
      owner,
      paymentTerms,
      projectId,
      restDays,
      selectedClientRecord?.name,
      specialInstructions,
      startDate,
      suppliesCost,
      suppliesSelling,
      taxPercent,
      title,
      tvProgram,
      user.name,
      validity,
      version,
    ],
  );

  const handleCheckAvailability = useCallback(async () => {
    if (allocations.length === 0) {
      setConflicts([]);
      setWarnings([]);
      onNotify("Add at least one Staff, Equipment, or Service allocation to verify availability.");
      return true;
    }
    setBusyAction("check");
    setErrorBanner("");
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-cmcs-role": role,
          "x-cmcs-actor": user.name,
        },
        body: JSON.stringify(buildPayload("check_availability")),
      });
      const json = await safeParseJson<{
        success?: boolean;
        error?: string;
        data?: { valid: boolean; conflicts: ResourceConflictItem[]; warnings: string[] };
      }>(res);
      if (!res.ok || !json?.success || !json.data) {
        setErrorBanner(json?.error || "Could not verify resource availability.");
        return false;
      }
      setConflicts(json.data.conflicts ?? []);
      setWarnings(json.data.warnings ?? []);
      if (json.data.valid) {
        onNotify(`All ${allocations.length} allocated resource(s) are available for the selected schedule.`);
        return true;
      } else {
        setErrorBanner(
          `${json.data.conflicts.length} scheduling or capacity conflict(s) detected. Resolve before submitting.`,
        );
        return false;
      }
    } catch {
      setErrorBanner("Failed to reach server availability validator.");
      return false;
    } finally {
      setBusyAction(null);
    }
  }, [allocations.length, buildPayload, onNotify, user.name]);

  const validateBasicForm = useCallback(() => {
    if (!title.trim()) {
      setErrorBanner("Project title is required in Section 1 (Project Information).");
      setActiveSection("info");
      return false;
    }
    if (!clientName.trim() && !clientId) {
      setErrorBanner("Select or create a CRM Client in Section 1.");
      setActiveSection("info");
      return false;
    }
    if (!startDate || !endDate || endDate < startDate) {
      setErrorBanner("Select valid overall Start and End dates (End >= Start).");
      setActiveSection("info");
      return false;
    }
    return true;
  }, [clientId, clientName, endDate, startDate, title]);

  const handlePersist = useCallback(
    async (mode: "save_draft" | "submit") => {
      if (!validateBasicForm()) return;
      setBusyAction(mode === "save_draft" ? "draft" : "submit");
      setErrorBanner("");

      const effectiveMode: "save_draft" | "submit" | "update" =
        mode === "save_draft"
          ? "save_draft"
          : isEditing &&
              existingProject?.approvalStatus &&
              existingProject.approvalStatus !== "Draft" &&
              existingProject.approvalStatus !== "Changes Requested"
            ? "update"
            : "submit";

      if (onSaveProjectBundle) {
        const result = await onSaveProjectBundle(buildPayload(effectiveMode), effectiveMode);
        setBusyAction(null);
        if (!result.ok) {
          setErrorBanner(result.error || "Failed to save project.");
          if (result.conflicts?.length) {
            setConflicts(result.conflicts);
            setActiveSection("allocation");
          }
          return;
        }
        if (result.bundle) {
          setProjectId(result.bundle.project.id);
          setAllocations(result.bundle.allocations);
        }
        setConflicts([]);
        if (onRefreshResources) await onRefreshResources();
        if (mode === "submit") {
          onBack();
        }
        return;
      }

      // Direct fallback API call when mounted outside Dashboard wrapper
      try {
        const res = await fetch("/api/projects", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-cmcs-role": role,
            "x-cmcs-actor": user.name,
          },
          body: JSON.stringify(buildPayload(effectiveMode)),
        });
        const json = await safeParseJson<{
          success?: boolean;
          error?: string;
          details?: ResourceConflictItem[];
          data?: ProjectRecordBundle;
        }>(res);
        if (!res.ok || !json?.success || !json.data) {
          setErrorBanner(json?.error || "Server rejected project submission.");
          if (Array.isArray(json?.details)) {
            setConflicts(json.details);
            setActiveSection("allocation");
          }
          return;
        }
        setProjectId(json.data.project.id);
        setAllocations(json.data.allocations);
        onNotify(
          mode === "save_draft"
            ? `Draft ${json.data.project.id} saved without holding capacity.`
            : `${json.data.project.id} submitted with provisional resource holds.`,
        );
        if (onRefreshResources) await onRefreshResources();
        if (mode === "submit") onBack();
      } catch {
        setErrorBanner("Failed to connect to Projects API.");
      } finally {
        setBusyAction(null);
      }
    },
    [
      buildPayload,
      existingProject?.approvalStatus,
      isEditing,
      onBack,
      onNotify,
      onRefreshResources,
      onSaveProjectBundle,
      user.name,
      validateBasicForm,
    ],
  );

  const handleDelete = useCallback(async () => {
    if (!projectId) {
      onBack();
      return;
    }
    setBusyAction("delete");
    try {
      if (onDeleteProject) {
        const res = await onDeleteProject(projectId);
        if (!res.ok) {
          setErrorBanner(res.error || "Could not delete project.");
          return;
        }
        onBack();
        return;
      }
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "DELETE",
        headers: { "x-cmcs-role": role, "x-cmcs-actor": user.name },
      });
      const json = await safeParseJson<{ success?: boolean; error?: string }>(res);
      if (!res.ok || !json?.success) {
        setErrorBanner(json?.error || "Could not delete project.");
        return;
      }
      onNotify(`Project ${projectId} deleted and holds released.`);
      if (onRefreshResources) await onRefreshResources();
      onBack();
    } finally {
      setBusyAction(null);
    }
  }, [onBack, onDeleteProject, onNotify, onRefreshResources, projectId, user.name]);

  const handleDuplicate = useCallback(() => {
    setProjectId("");
    setTitle((t) => (t ? `${t} (Copy)` : "Copied Production Project"));
    setAllocations((prev) =>
      prev.map((a) => ({
        ...a,
        id: `PAL-NEW-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        bookingStatus: "Draft",
        linkedCrewAllocationId: undefined,
        linkedEquipmentBookingId: undefined,
        linkedServiceAllocationId: undefined,
      })),
    );
    onNotify("Duplicated into a fresh Draft workspace.");
  }, [onNotify]);

  const handleSaveQuickClient = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!quickClientForm.name.trim()) {
        onNotify("Client name is required.");
        return;
      }
      if (!onCreateClient) {
        onNotify("Use Resources → Client to add new CRM clients.");
        return;
      }
      const created = await onCreateClient({
        name: quickClientForm.name.trim(),
        contactPerson: quickClientForm.contactPerson.trim(),
        phone: quickClientForm.phone.trim(),
        email: quickClientForm.email.trim(),
        address: quickClientForm.address.trim(),
        type: quickClientForm.type,
        notes: "Added via Project Workspace",
      });
      if (created) {
        setClientId(created.id);
        setClientName(created.name);
        setClientContactPerson(created.contactPerson);
        setClientPhone(created.phone);
        setClientEmail(created.email);
        setClientAddress(created.address);
        setShowQuickClient(false);
        setQuickClientForm({
          name: "",
          contactPerson: "",
          phone: "",
          email: "",
          address: "",
          type: "Company",
        });
      }
    },
    [onCreateClient, onNotify, quickClientForm],
  );

  const staffCount = allocations.filter((a) => a.resourceType === "Staff").length;
  const equipCount = allocations.filter((a) => a.resourceType === "Equipment").length;
  const serviceCount = allocations.filter((a) => a.resourceType === "Services").length;
  const currentApprovalLabel = existingProject?.approvalStatus ?? "Draft";
  const canDelete =
    !existingProject ||
    existingProject.approvalStatus === "Draft" ||
    existingProject.approvalStatus === "Rejected" ||
    existingProject.approvalStatus === "Changes Requested";

  return (
    <section className="pw-shell" aria-label="Project creation workspace">
      {/* Top Workspace Header */}
      <header className="pw-topbar">
        <div className="pw-topbar-title">
          <div className="pw-breadcrumb">
            <button type="button" className="pw-back-link" onClick={onBack}>
              <ArrowLeft size={14} /> Production / Projects
            </button>
            <span aria-hidden="true">/</span>
            <span>{projectId || "New Project"}</span>
          </div>
          <h1>{title.trim() || (isEditing ? `Edit ${projectId}` : "Create production project")}</h1>
          <p>
            Integrate CRM client records, allocate staff, equipment &amp; services with real-time
            availability validation, and build an accurate multi-currency quotation estimate.
          </p>
        </div>

        <div className="pw-topbar-actions">
          <button
            type="button"
            className="button button-secondary pw-btn"
            onClick={handleDuplicate}
            title="Duplicate into new draft"
          >
            <Copy size={14} /> Duplicate
          </button>
          {canDelete && (
            <button
              type="button"
              className="button button-secondary pw-btn pw-btn-danger"
              onClick={handleDelete}
              disabled={busyAction !== null}
            >
              <Trash2 size={14} /> {projectId ? "Delete" : "Discard"}
            </button>
          )}
          <button
            type="button"
            className="button button-secondary pw-btn"
            onClick={handleCheckAvailability}
            disabled={busyAction !== null}
          >
            <RefreshCw size={14} /> Check availability
          </button>
          <button
            type="button"
            className="button button-secondary pw-btn"
            onClick={() => handlePersist("save_draft")}
            disabled={busyAction !== null}
          >
            <Save size={14} /> {busyAction === "draft" ? "Saving..." : "Save draft"}
          </button>
          <button
            type="button"
            className="button button-primary pw-btn"
            onClick={() => handlePersist("submit")}
            disabled={busyAction !== null}
          >
            <Send size={14} />
            {busyAction === "submit"
              ? "Validating..."
              : isEditing && currentApprovalLabel === "Approved"
                ? "Save changes"
                : "Submit for approval"}
          </button>
        </div>
      </header>

      {/* Status & Metadata Strip */}
      <div className="pw-meta-strip">
        <div className="pw-meta-cell">
          <small>Project ID</small>
          <strong className="tabular-nums">{projectId || "Auto on save"}</strong>
        </div>
        <div className="pw-meta-cell">
          <small>Approval status</small>
          <strong className={`pw-status-text pw-status-${currentApprovalLabel.toLowerCase().replaceAll(" ", "-")}`}>
            {currentApprovalLabel}
          </strong>
        </div>
        <div className="pw-meta-cell">
          <small>Execution stage</small>
          <select
            aria-label="Execution stage"
            value={executionStatus}
            onChange={(e) =>
              setExecutionStatus(e.target.value as "Upcoming" | "In Progress" | "Completed")
            }
          >
            <option value="Upcoming">Upcoming</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
          </select>
        </div>
        <div className="pw-meta-cell">
          <small>Project currency</small>
          <select
            aria-label="Project currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as ProjectCurrency)}
          >
            <option value="USD">USD ($)</option>
            <option value="AFN">AFN (؋)</option>
          </select>
        </div>
        <div className="pw-meta-cell">
          <small>Prepared by</small>
          <strong>{user.name}</strong>
        </div>
        <div className="pw-meta-cell">
          <small>Quote date</small>
          <strong className="tabular-nums">{existingProject?.createdAt ?? today}</strong>
        </div>
      </div>

      {/* Four-Section Navigation */}
      <nav className="pw-section-nav" aria-label="Project workspace sections">
        {SECTION_META.map((sec) => {
          const isCurrent = activeSection === sec.id;
          let badge = "";
          if (sec.id === "info") badge = clientName ? clientName : "Incomplete";
          if (sec.id === "allocation") badge = `${allocations.length} items`;
          if (sec.id === "schedule") badge = `${scheduleBounds.totalDays} days`;
          if (sec.id === "financial") badge = formatMoney(financials.quotedTotal, currency);
          return (
            <button
              key={sec.id}
              type="button"
              className={`pw-section-tab ${isCurrent ? "active" : ""}`}
              onClick={() => setActiveSection(sec.id)}
            >
              <span className="pw-step-num tabular-nums">{sec.step}</span>
              <span className="pw-step-copy">
                <strong>{sec.label}</strong>
                <small className="tabular-nums">
                  {badge}
                  {sec.id === "allocation" && conflicts.length > 0 && ` · ${conflicts.length} conflict`}
                </small>
              </span>
            </button>
          );
        })}
      </nav>

      {/* Error / Conflict Alert Banner */}
      {(errorBanner || conflicts.length > 0) && (
        <div className="pw-alert-banner" role="alert">
          <ShieldAlert size={18} />
          <div className="pw-alert-body">
            <strong>{errorBanner || "Availability or Capacity Conflict Detected"}</strong>
            {conflicts.length > 0 && (
              <ul>
                {conflicts.map((c, idx) => (
                  <li key={`${c.resourceId}-${idx}`}>{c.reason}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {warnings.length > 0 && conflicts.length === 0 && (
        <div className="pw-warn-banner">
          <AlertTriangle size={16} />
          <div>
            {warnings.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
        </div>
      )}

      {/* Main Cohesive Two-Column Workspace Body */}
      <div className="pw-grid">
        <div className="pw-main">
          {/* SECTION 1: PROJECT INFORMATION */}
          {activeSection === "info" && (
            <section className="pw-card" aria-label="Project Information">
              <div className="pw-card-head">
                <div>
                  <span className="pw-kicker">Section 01 · Client &amp; Brief</span>
                  <h2>Project Information</h2>
                </div>
                <div className="pw-head-actions">
                  {onCreateClient && (
                    <button
                      type="button"
                      className="button button-secondary pw-btn-sm"
                      onClick={() => setShowQuickClient((v) => !v)}
                    >
                      <UserPlus size={14} /> {showQuickClient ? "Close client form" : "Quick add CRM client"}
                    </button>
                  )}
                </div>
              </div>

              {showQuickClient && (
                <form className="pw-quick-client-box" onSubmit={handleSaveQuickClient}>
                  <div className="pw-quick-client-head">
                    <strong>Register new CRM Client</strong>
                    <small>Saves immediately into CMCS Resources → Client directory without duplication.</small>
                  </div>
                  <div className="pw-form-grid pw-form-grid-3">
                    <label>
                      Client / Organization Name *
                      <input
                        value={quickClientForm.name}
                        onChange={(e) =>
                          setQuickClientForm((f) => ({ ...f, name: e.target.value }))
                        }
                        placeholder="e.g. UNICEF Afghanistan"
                      />
                    </label>
                    <label>
                      Client Type
                      <select
                        value={quickClientForm.type}
                        onChange={(e) =>
                          setQuickClientForm((f) => ({ ...f, type: e.target.value as Client["type"] }))
                        }
                      >
                        <option value="Company">Company</option>
                        <option value="Organization">Organization</option>
                        <option value="Individual">Individual</option>
                      </select>
                    </label>
                    <label>
                      Primary Contact Person
                      <input
                        value={quickClientForm.contactPerson}
                        onChange={(e) =>
                          setQuickClientForm((f) => ({ ...f, contactPerson: e.target.value }))
                        }
                        placeholder="Contact name"
                      />
                    </label>
                    <label>
                      Phone
                      <input
                        value={quickClientForm.phone}
                        onChange={(e) =>
                          setQuickClientForm((f) => ({ ...f, phone: e.target.value }))
                        }
                        placeholder="+93 700 000 000"
                      />
                    </label>
                    <label>
                      Email
                      <input
                        type="email"
                        value={quickClientForm.email}
                        onChange={(e) =>
                          setQuickClientForm((f) => ({ ...f, email: e.target.value }))
                        }
                        placeholder="contact@org.org"
                      />
                    </label>
                    <label>
                      Address
                      <input
                        value={quickClientForm.address}
                        onChange={(e) =>
                          setQuickClientForm((f) => ({ ...f, address: e.target.value }))
                        }
                        placeholder="District, City"
                      />
                    </label>
                  </div>
                  <div className="pw-quick-client-actions">
                    <button type="submit" className="button button-primary pw-btn-sm">
                      Save &amp; Select Client
                    </button>
                  </div>
                </form>
              )}

              {/* CRM Client Link */}
              <div className="pw-subsection">
                <h3>CRM Client &amp; Contact Information</h3>
                <div className="pw-form-grid pw-form-grid-2">
                  <label>
                    CRM Client Record *
                    <select
                      aria-label="CRM Client Record"
                      value={clientId}
                      onChange={(e) => handleSelectClient(e.target.value)}
                    >
                      <option value="">Select client from CRM directory...</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} · {c.id} ({c.type})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Client Contact Person
                    <input
                      value={clientContactPerson}
                      onChange={(e) => setClientContactPerson(e.target.value)}
                      placeholder="Auto-filled from CRM"
                    />
                  </label>
                  <label>
                    Contact Phone
                    <input
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      placeholder="Auto-filled from CRM"
                    />
                  </label>
                  <label>
                    Contact Email
                    <input
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      placeholder="Auto-filled from CRM"
                    />
                  </label>
                </div>
                <div className="pw-client-card-preview">
                  <Building2 size={15} />
                  <span>
                    <strong>{clientName || "No client selected"}</strong>
                    {selectedClientRecord ? ` · ${selectedClientRecord.type}` : ""}
                  </span>
                  <span className="pw-sep">·</span>
                  <span>
                    <Phone size={12} /> {clientPhone || "No phone"}
                  </span>
                  <span className="pw-sep">·</span>
                  <span>
                    <Mail size={12} /> {clientEmail || "No email"}
                  </span>
                  <span className="pw-sep">·</span>
                  <span>
                    <MapPin size={12} /> {clientAddress || "No address"}
                  </span>
                </div>
              </div>

              {/* Project Brief */}
              <div className="pw-subsection">
                <h3>Production Brief &amp; Timeline</h3>
                <div className="pw-form-grid pw-form-grid-3">
                  <label className="pw-span-2">
                    Project Title *
                    <input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. UNDP Documentary Field Series"
                    />
                  </label>
                  <label>
                    Production Manager *
                    <select
                      aria-label="Production Manager"
                      value={owner}
                      onChange={(e) => setOwner(e.target.value)}
                    >
                      {productionManagers.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Category
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    TV Program / Campaign
                    <input
                      value={tvProgram}
                      onChange={(e) => setTvProgram(e.target.value)}
                      placeholder="Optional broadcast program"
                    />
                  </label>
                  <label>
                    Quote Validity
                    <input
                      value={validity}
                      onChange={(e) => setValidity(e.target.value)}
                      placeholder="One Month"
                    />
                  </label>
                  <label>
                    Version
                    <input value={version} onChange={(e) => setVersion(e.target.value)} />
                  </label>
                  <label>
                    Country
                    <input value={country} onChange={(e) => setCountry(e.target.value)} />
                  </label>
                  <label>
                    City
                    <input value={city} onChange={(e) => setCity(e.target.value)} />
                  </label>
                  <label>
                    Overall Start Date *
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                    />
                  </label>
                  <label>
                    Overall End Date *
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                    />
                  </label>
                  <div className="pw-date-sync-cell">
                    <button
                      type="button"
                      className="button button-secondary pw-btn-sm"
                      onClick={syncDatesToAllocations}
                      disabled={allocations.length === 0}
                    >
                      Apply dates to {allocations.length} allocation(s)
                    </button>
                  </div>
                </div>
                <label className="pw-textarea-field">
                  Project Scope &amp; Deliverables Description
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Outline production deliverables, shoot locations, broadcast standards, and client expectations..."
                  />
                </label>
              </div>

              <div className="pw-section-footer">
                <span />
                <button
                  type="button"
                  className="button button-primary pw-btn"
                  onClick={() => setActiveSection("allocation")}
                >
                  Next: Resource Allocation <ArrowRight size={14} />
                </button>
              </div>
            </section>
          )}

          {/* SECTION 2: RESOURCE ALLOCATION */}
          {activeSection === "allocation" && (
            <section className="pw-card" aria-label="Resource Allocation">
              <div className="pw-card-head">
                <div>
                  <span className="pw-kicker">Section 02 · Live Resources &amp; Booking</span>
                  <h2>Resource Allocation</h2>
                </div>
                <div className="pw-head-actions">
                  {rateCardTemplates.length > 0 && (
                    <label className="pw-ratecard-select">
                      <span>Rate Card Preset</span>
                      <select
                        value={selectedRateCardId}
                        onChange={(e) => applyRateCardToExisting(e.target.value)}
                      >
                        <option value="">Default Resource Rates</option>
                        {rateCardTemplates.map((tpl) => (
                          <option key={tpl.id} value={tpl.id}>
                            {tpl.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </div>

              {/* Resource Picker */}
              <div className="pw-picker">
                <div className="pw-picker-tabs" role="tablist" aria-label="Resource categories">
                  {(
                    [
                      { id: "Staff", label: "Staff (Employees & Crew)", icon: Users },
                      { id: "Equipment", label: "Equipment (Internal & Suppliers)", icon: Package },
                      { id: "Services", label: "Chinar Services", icon: Clapperboard },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const count = mergedCatalog.filter((c) => c.resourceType === tab.id).length;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={resourceTab === tab.id}
                        className={resourceTab === tab.id ? "active" : ""}
                        onClick={() => {
                          setResourceTab(tab.id);
                          setSourceFilter("All");
                        }}
                      >
                        <Icon size={14} />
                        <span>{tab.label}</span>
                        <small className="tabular-nums">{count}</small>
                      </button>
                    );
                  })}
                </div>

                <div className="pw-picker-filters">
                  <label className="inline-search pw-search">
                    <Search size={14} />
                    <input
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder={`Search live ${resourceTab.toLowerCase()} directory...`}
                    />
                  </label>
                  <select
                    aria-label="Filter resource source"
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value)}
                  >
                    {sourceFilterOptions.map((src) => (
                      <option key={src} value={src}>
                        {src === "All" ? "All sources" : src}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="pw-catalog-list">
                  {filteredCatalog.map((item) => (
                    <div
                      key={`${item.resourceSource}:${item.resourceId}`}
                      className={`pw-catalog-row ${!item.isSelectable ? "unavailable" : ""}`}
                    >
                      <div className="pw-catalog-main">
                        <div className="pw-catalog-title-row">
                          <strong>{item.name}</strong>
                          <span className="pw-meta-inline">
                            {item.code} · {sourceDisplayLabel(item.resourceSource)}
                          </span>
                        </div>
                        <small>
                          {item.assignedFunction} · {item.subtitle}
                        </small>
                      </div>
                      <div className="pw-catalog-metrics tabular-nums">
                        <span
                          className={`pw-avail-tag ${
                            !item.isSelectable
                              ? "blocked"
                              : item.statusLabel === "Busy"
                                ? "warn"
                                : "ok"
                          }`}
                        >
                          {item.statusLabel}
                        </span>
                        <span className="pw-rate-preview">
                          {formatMoney(item.defaultSellingRate, item.defaultCurrency)} · {item.defaultUnit}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="button button-secondary pw-btn-sm"
                        disabled={!item.isSelectable}
                        onClick={() => handleAddResource(item)}
                      >
                        <Plus size={14} /> Allocate
                      </button>
                    </div>
                  ))}
                  {filteredCatalog.length === 0 && (
                    <div className="pw-empty-inline">
                      No matching {resourceTab.toLowerCase()} records found in live Resources.
                    </div>
                  )}
                </div>
              </div>

              {/* Allocated Lines Table */}
              <div className="pw-alloc-table-section">
                <div className="pw-table-head-bar">
                  <div>
                    <h3>Selected Project Allocations ({allocations.length})</h3>
                    <p>
                      {existingProject?.approvalStatus === "Approved"
                        ? "Changes update confirmed bookings."
                        : "Draft projects do not hold capacity. Submitting places provisional holds; CEO approval confirms bookings."}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="button button-secondary pw-btn-sm"
                    onClick={handleCheckAvailability}
                    disabled={busyAction !== null || allocations.length === 0}
                  >
                    <CheckCircle2 size={14} /> Verify Dates &amp; Stock
                  </button>
                </div>

                {allocations.length === 0 ? (
                  <div className="pw-empty-box">
                    <ClipboardList size={26} />
                    <strong>No resources allocated yet</strong>
                    <p>Select Staff, Equipment, or Chinar Services from the live directory above.</p>
                  </div>
                ) : (
                  <div className="pw-table-scroll">
                    <table className="pw-alloc-table">
                      <thead>
                        <tr>
                          <th>Resource &amp; Source</th>
                          <th>Assigned Function</th>
                          <th>Qty</th>
                          <th>Unit</th>
                          <th>Booking Window</th>
                          <th>Curr</th>
                          <th>Cost Rate</th>
                          <th>Selling Rate</th>
                          <th>Disc %</th>
                          <th>Total ({currency})</th>
                          <th>Status</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {allocations.map((line) => {
                          const hasConflict = conflictingAllocationIds.has(line.id);
                          const totals = computeAllocationLineTotals(line, currency, exchangeRate);
                          return (
                            <tr key={line.id} className={hasConflict ? "pw-row-conflict" : ""}>
                              <td>
                                <strong className="pw-cell-title">{line.resourceLabel}</strong>
                                <small className="pw-cell-sub">
                                  {line.resourceType} · {sourceDisplayLabel(line.resourceSource)}
                                  {line.supplierName ? ` (${line.supplierName})` : ""}
                                </small>
                              </td>
                              <td>
                                <input
                                  aria-label={`Function for ${line.resourceLabel}`}
                                  value={line.assignedFunction}
                                  onChange={(e) =>
                                    handleUpdateAllocation(line.id, {
                                      assignedFunction: e.target.value,
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min={1}
                                  step={1}
                                  aria-label={`Quantity for ${line.resourceLabel}`}
                                  value={line.quantity}
                                  disabled={line.resourceType !== "Equipment"}
                                  onChange={(e) =>
                                    handleUpdateAllocation(line.id, {
                                      quantity: Math.max(1, Number(e.target.value) || 1),
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <select
                                  aria-label={`Unit for ${line.resourceLabel}`}
                                  value={line.unitType}
                                  onChange={(e) =>
                                    handleUpdateAllocation(line.id, {
                                      unitType: e.target.value as ProjectUnitType,
                                    })
                                  }
                                >
                                  {UNITS.map((u) => (
                                    <option key={u} value={u}>
                                      {u}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <div className="pw-date-pair">
                                  <input
                                    type="date"
                                    aria-label={`Start date for ${line.resourceLabel}`}
                                    value={line.startDateTime.slice(0, 10)}
                                    onChange={(e) =>
                                      handleUpdateAllocation(line.id, {
                                        startDateTime: `${e.target.value}T08:00`,
                                      })
                                    }
                                  />
                                  <input
                                    type="date"
                                    aria-label={`End date for ${line.resourceLabel}`}
                                    value={line.endDateTime.slice(0, 10)}
                                    onChange={(e) =>
                                      handleUpdateAllocation(line.id, {
                                        endDateTime: `${e.target.value}T17:00`,
                                      })
                                    }
                                  />
                                </div>
                              </td>
                              <td>
                                <select
                                  aria-label={`Currency for ${line.resourceLabel}`}
                                  value={line.originalCurrency}
                                  onChange={(e) =>
                                    handleUpdateAllocation(line.id, {
                                      originalCurrency: e.target.value as ProjectCurrency,
                                    })
                                  }
                                >
                                  <option value="USD">USD</option>
                                  <option value="AFN">AFN</option>
                                </select>
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  aria-label={`Cost rate for ${line.resourceLabel}`}
                                  value={line.costRate}
                                  onChange={(e) =>
                                    handleUpdateAllocation(line.id, {
                                      costRate: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  aria-label={`Selling rate for ${line.resourceLabel}`}
                                  value={line.sellingRate}
                                  onChange={(e) =>
                                    handleUpdateAllocation(line.id, {
                                      sellingRate: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step={1}
                                  aria-label={`Discount percent for ${line.resourceLabel}`}
                                  value={line.discountPercent}
                                  onChange={(e) =>
                                    handleUpdateAllocation(line.id, {
                                      discountPercent: Math.min(
                                        100,
                                        Math.max(0, Number(e.target.value) || 0),
                                      ),
                                    })
                                  }
                                />
                              </td>
                              <td className="tabular-nums pw-line-total">
                                <strong>{formatMoney(totals.lineSellingProject, currency)}</strong>
                                <small>Cost {formatMoney(totals.lineCostProject, currency)}</small>
                              </td>
                              <td>
                                <span
                                  className={`pw-booking-tag pw-booking-${line.bookingStatus.toLowerCase()}`}
                                >
                                  {line.bookingStatus}
                                </span>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="icon-button"
                                  onClick={() => handleRemoveAllocation(line.id)}
                                  aria-label={`Remove ${line.resourceLabel}`}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="pw-section-footer">
                <button
                  type="button"
                  className="button button-secondary pw-btn"
                  onClick={() => setActiveSection("info")}
                >
                  <ArrowLeft size={14} /> Project Information
                </button>
                <button
                  type="button"
                  className="button button-primary pw-btn"
                  onClick={() => setActiveSection("schedule")}
                >
                  Next: Resource Schedule <ArrowRight size={14} />
                </button>
              </div>
            </section>
          )}

          {/* SECTION 3: RESOURCE SCHEDULE */}
          {activeSection === "schedule" && (
            <section className="pw-card" aria-label="Resource Schedule">
              <div className="pw-card-head">
                <div>
                  <span className="pw-kicker">Section 03 · Timeline &amp; Conflicts</span>
                  <h2>Resource Schedule</h2>
                </div>
                <div className="pw-head-actions">
                  <span className="pw-schedule-span tabular-nums">
                    <CalendarDays size={14} /> {scheduleBounds.minDate} to {scheduleBounds.maxDate} (
                    {scheduleBounds.totalDays} days)
                  </span>
                  <button
                    type="button"
                    className="button button-secondary pw-btn-sm"
                    onClick={handleCheckAvailability}
                    disabled={busyAction !== null || allocations.length === 0}
                  >
                    <RefreshCw size={14} /> Re-verify conflicts
                  </button>
                </div>
              </div>

              {allocations.length === 0 ? (
                <div className="pw-empty-box">
                  <CalendarDays size={26} />
                  <strong>No scheduled resources to display</strong>
                  <p>Allocate Staff, Equipment, or Services in Section 2 to plot the timeline.</p>
                </div>
              ) : (
                <div className="pw-gantt">
                  <div className="pw-gantt-header">
                    <div className="pw-gantt-label-col">Resource &amp; Function</div>
                    <div className="pw-gantt-track-col">
                      <div className="pw-gantt-ticks tabular-nums">
                        {scheduleBounds.ticks.map((tick) => (
                          <span key={tick}>{tick.slice(5)}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                  {allocations.map((line) => {
                    const lStart = line.startDateTime.slice(0, 10) || scheduleBounds.minDate;
                    const lEnd = line.endDateTime.slice(0, 10) || lStart;
                    const sTs = Date.parse(`${lStart}T00:00:00Z`);
                    const eTs = Date.parse(`${lEnd}T00:00:00Z`);
                    const offsetDays = Math.max(
                      0,
                      Math.round((sTs - scheduleBounds.minTs) / 86400000),
                    );
                    const durationDays = Math.max(1, Math.round((eTs - sTs) / 86400000) + 1);
                    const leftPct = (offsetDays / scheduleBounds.totalDays) * 100;
                    const widthPct = Math.max(
                      6,
                      Math.min(100 - leftPct, (durationDays / scheduleBounds.totalDays) * 100),
                    );
                    const isConflict = conflictingAllocationIds.has(line.id);

                    return (
                      <div key={line.id} className="pw-gantt-row">
                        <div className="pw-gantt-label-col">
                          <strong>{line.resourceLabel}</strong>
                          <small className="tabular-nums">
                            {line.resourceType} · {line.assignedFunction} · Qty {line.quantity}
                          </small>
                        </div>
                        <div className="pw-gantt-track-col">
                          <div className="pw-gantt-rail">
                            <div
                              className={`pw-gantt-bar pw-bar-${line.resourceType.toLowerCase()} ${
                                isConflict ? "pw-bar-conflict" : ""
                              }`}
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                              title={`${line.resourceLabel}: ${lStart} to ${lEnd} (${line.bookingStatus})`}
                            >
                              <span className="tabular-nums">
                                {lStart.slice(5)} → {lEnd.slice(5)} · {line.bookingStatus}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pw-section-footer">
                <button
                  type="button"
                  className="button button-secondary pw-btn"
                  onClick={() => setActiveSection("allocation")}
                >
                  <ArrowLeft size={14} /> Resource Allocation
                </button>
                <button
                  type="button"
                  className="button button-primary pw-btn"
                  onClick={() => setActiveSection("financial")}
                >
                  Next: Financial Estimate <ArrowRight size={14} />
                </button>
              </div>
            </section>
          )}

          {/* SECTION 4: FINANCIAL ESTIMATE */}
          {activeSection === "financial" && (
            <section className="pw-card" aria-label="Financial Estimate">
              <div className="pw-card-head">
                <div>
                  <span className="pw-kicker">Section 04 · Costing, Currency &amp; Quotation</span>
                  <h2>Financial Estimate</h2>
                </div>
                <div className="pw-head-actions">
                  <span className="pw-currency-note tabular-nums">
                    1 USD = {exchangeRate} AFN
                  </span>
                </div>
              </div>

              <div className="pw-subsection">
                <h3>Resource Cost vs. Selling Rollup ({currency})</h3>
                <div className="pw-fin-table-wrap">
                  <table className="pw-fin-table tabular-nums">
                    <thead>
                      <tr>
                        <th>Cost Category</th>
                        <th>Internal Cost</th>
                        <th>Client Selling</th>
                        <th>Margin</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Staff ({staffCount} allocated)</td>
                        <td>{formatMoney(financials.staffCost, currency)}</td>
                        <td>
                          <strong>{formatMoney(financials.staffSelling, currency)}</strong>
                          {financials.staffRestDeduction > 0 && (
                            <small className="pw-fin-subnote">
                              Orig {formatMoney(financials.originalStaffSelling, currency)} · Rest −
                              {formatMoney(financials.staffRestDeduction, currency)}
                            </small>
                          )}
                        </td>
                        <td>{formatMoney(financials.staffSelling - financials.staffCost, currency)}</td>
                      </tr>
                      <tr>
                        <td>Equipment ({equipCount} allocated)</td>
                        <td>{formatMoney(financials.equipmentCost, currency)}</td>
                        <td>
                          <strong>{formatMoney(financials.equipmentSelling, currency)}</strong>
                          {financials.equipmentRestDeduction > 0 && (
                            <small className="pw-fin-subnote">
                              Orig {formatMoney(financials.originalEquipmentSelling, currency)} · Rest −
                              {formatMoney(financials.equipmentRestDeduction, currency)}
                            </small>
                          )}
                        </td>
                        <td>{formatMoney(financials.equipmentSelling - financials.equipmentCost, currency)}</td>
                      </tr>
                      <tr>
                        <td>Services ({serviceCount} allocated)</td>
                        <td>{formatMoney(financials.servicesCost, currency)}</td>
                        <td>{formatMoney(financials.servicesSelling, currency)}</td>
                        <td>{formatMoney(financials.servicesSelling - financials.servicesCost, currency)}</td>
                      </tr>
                      <tr>
                        <td>Copyrights &amp; Licensing</td>
                        <td>{formatMoney(financials.copyrightsCost, currency)}</td>
                        <td>{formatMoney(financials.copyrightsSelling, currency)}</td>
                        <td>{formatMoney(financials.copyrightsSelling - financials.copyrightsCost, currency)}</td>
                      </tr>
                      <tr>
                        <td>Production Supplies</td>
                        <td>{formatMoney(financials.suppliesCost, currency)}</td>
                        <td>{formatMoney(financials.suppliesSelling, currency)}</td>
                        <td>{formatMoney(financials.suppliesSelling - financials.suppliesCost, currency)}</td>
                      </tr>
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>Rollup Totals (Net of Rest Deduction)</td>
                        <td>{formatMoney(financials.totalCost, currency)}</td>
                        <td>
                          <strong>{formatMoney(financials.grossSelling, currency)}</strong>
                          {financials.restDeductionAmount > 0 && (
                            <small className="pw-fin-subnote">
                              Before Rest {formatMoney(financials.originalGrossSelling, currency)} · Rest −
                              {formatMoney(financials.restDeductionAmount, currency)}
                            </small>
                          )}
                        </td>
                        <td>{formatMoney(financials.grossSelling - financials.totalCost, currency)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* REST PERIOD DEDUCTION SUBSECTION */}
              <div className="pw-subsection pw-rest-subsection" aria-label="Rest Period Deduction">
                <div className="pw-rest-head">
                  <div>
                    <h3>Rest Period Deduction</h3>
                    <p>
                      Configure independent client-selling rest deductions per resource category.
                      Internal resource costs, supplier payables, freelancer fees, and salaries are never affected.
                    </p>
                  </div>
                  {financials.restDays > 0 && (
                    <span className="pw-rest-days-tag tabular-nums">
                      Quotation Label: {financials.restDays} {financials.restDays === 1 ? "Day" : "Days"}
                    </span>
                  )}
                </div>

                <div className="pw-rest-grid">
                  {(
                    [
                      {
                        letter: "A",
                        key: "internalEquipment" as const,
                        title: "Internal Equipment",
                        subtitle: "Internal fleet & equipment kits",
                        emptyText: "No internal equipment assigned to this project.",
                        percent: internalEquipmentRestPercent,
                        onPercentChange: setInternalEquipmentRestPercent,
                      },
                      {
                        letter: "B",
                        key: "externalEquipment" as const,
                        title: "External Equipment",
                        subtitle: "External supplier rental equipment",
                        emptyText: "No external equipment assigned to this project.",
                        percent: externalEquipmentRestPercent,
                        onPercentChange: setExternalEquipmentRestPercent,
                      },
                      {
                        letter: "C",
                        key: "internalEmployees" as const,
                        title: "Internal Employees",
                        subtitle: "CMCS permanent & internal staff",
                        emptyText: "No internal employees assigned to this project.",
                        percent: internalEmployeesRestPercent,
                        onPercentChange: setInternalEmployeesRestPercent,
                      },
                      {
                        letter: "D",
                        key: "externalStaff" as const,
                        title: "External Staff / Crew / Freelancers",
                        subtitle: "Freelancers & contracted crew",
                        emptyText: "No external staff / crew / freelancers assigned to this project.",
                        percent: externalStaffRestPercent,
                        onPercentChange: setExternalStaffRestPercent,
                      },
                    ]
                  ).map((cfg) => {
                    const sec = financials.restPeriod.sections[cfg.key];
                    const hasItems = sec.assignedCount > 0;
                    return (
                      <article
                        key={cfg.key}
                        className={`pw-rest-card ${!hasItems ? "pw-rest-card-empty" : ""}`}
                        data-rest-section={cfg.key}
                      >
                        <div className="pw-rest-card-head">
                          <div>
                            <span className="pw-rest-letter">{cfg.letter}.</span>
                            <strong>{cfg.title}</strong>
                            <small>{cfg.subtitle}</small>
                          </div>
                          <span className="pw-rest-count tabular-nums">
                            {hasItems ? `${sec.assignedCount} assigned` : "0 assigned"}
                          </span>
                        </div>

                        {hasItems ? (
                          <div className="pw-rest-resource-list" title={sec.assignedResourceNames.join(", ")}>
                            {sec.assignedResourceNames.map((name, idx) => (
                              <span key={`${cfg.key}-${idx}`} className="pw-rest-resource-chip">
                                {name}
                                {sec.assignedFunctions[idx] ? ` (${sec.assignedFunctions[idx]})` : ""}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="pw-rest-empty-msg">{cfg.emptyText}</p>
                        )}

                        <div className="pw-rest-metrics tabular-nums">
                          <div>
                            <span>Original Selling</span>
                            <strong>{formatMoney(sec.originalSelling, currency)}</strong>
                          </div>
                          <label>
                            <span>Rest Percentage (%)</span>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="any"
                              aria-label={`${cfg.title} Rest Percentage`}
                              value={cfg.percent}
                              onChange={(e) => {
                                const raw = Number(e.target.value);
                                cfg.onPercentChange(
                                  Number.isFinite(raw) ? Math.min(100, Math.max(0, raw)) : 0,
                                );
                              }}
                            />
                          </label>
                          <div>
                            <span>Rest Deduction</span>
                            <strong className={sec.restDeduction > 0 ? "pw-rest-deduct-val" : ""}>
                              {sec.restDeduction > 0 ? `−${formatMoney(sec.restDeduction, currency)}` : formatMoney(0, currency)}
                            </strong>
                          </div>
                          <div>
                            <span>Net Amount</span>
                            <strong className="pw-rest-net-val">
                              {formatMoney(sec.netAmount, currency)}
                            </strong>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className="pw-rest-footer">
                  <label className="pw-rest-days-field">
                    <span>Number of Rest Days (Manual Label Only)</span>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      aria-label="Number of Rest Days"
                      value={restDays}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        setRestDays(Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0);
                      }}
                    />
                    <small>
                      Used only to label client quotations (e.g., &ldquo;Rest Period Deduction – {restDays || 4} Days&rdquo;).
                      Never multiplied into percentage math or auto-filled from dates.
                    </small>
                  </label>

                  <div className="pw-rest-totals tabular-nums">
                    <div>
                      <span>Original Resource Total</span>
                      <strong>{formatMoney(financials.originalResourceSelling, currency)}</strong>
                    </div>
                    <div>
                      <span>
                        Total Rest Deduction
                        {financials.restDays > 0 ? ` (${financials.restDays} ${financials.restDays === 1 ? "Day" : "Days"})` : ""}
                      </span>
                      <strong className={financials.restDeductionAmount > 0 ? "pw-rest-deduct-val" : ""}>
                        {financials.restDeductionAmount > 0
                          ? `−${formatMoney(financials.restDeductionAmount, currency)}`
                          : formatMoney(0, currency)}
                      </strong>
                    </div>
                    <div className="pw-rest-total-net">
                      <span>Net Resource Total</span>
                      <strong>{formatMoney(financials.netResourceSelling, currency)}</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pw-subsection">
                <h3>Additional Line Items, Currency &amp; Commercial Terms</h3>
                <div className="pw-form-grid pw-form-grid-4">
                  <label>
                    Copyrights Cost ({currency})
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={copyrightsCost}
                      onChange={(e) => setCopyrightsCost(Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>
                  <label>
                    Copyrights Selling ({currency})
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={copyrightsSelling}
                      onChange={(e) => setCopyrightsSelling(Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>
                  <label>
                    Supplies Cost ({currency})
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={suppliesCost}
                      onChange={(e) => setSuppliesCost(Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>
                  <label>
                    Supplies Selling ({currency})
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={suppliesSelling}
                      onChange={(e) => setSuppliesSelling(Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>
                  <label>
                    Project Discount (%)
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      value={discountPercent}
                      onChange={(e) =>
                        setDiscountPercent(Math.min(100, Math.max(0, Number(e.target.value) || 0)))
                      }
                    />
                  </label>
                  <label>
                    Additional Fees ({currency})
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={additionalFees}
                      onChange={(e) => setAdditionalFees(Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>
                  <label>
                    Tax Rate (%)
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={taxPercent}
                      onChange={(e) => setTaxPercent(Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>
                  <label>
                    Exchange Rate (1 USD → AFN)
                    <input
                      type="number"
                      min={1}
                      step="any"
                      value={exchangeRate}
                      onChange={(e) => setExchangeRate(Math.max(1, Number(e.target.value) || 70))}
                    />
                  </label>
                </div>
                <div className="pw-form-grid pw-form-grid-3">
                  <label>
                    Payment Terms
                    <input
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(e.target.value)}
                      placeholder="30 days"
                    />
                  </label>
                  <label>
                    Internal Operations Notes
                    <input
                      value={internalNotes}
                      onChange={(e) => setInternalNotes(e.target.value)}
                      placeholder="Crew call logistics or approvals"
                    />
                  </label>
                  <label>
                    Quotation / Commercial Notes
                    <input
                      value={financialNotes}
                      onChange={(e) => setFinancialNotes(e.target.value)}
                      placeholder="Terms printed on client quote"
                    />
                  </label>
                </div>
                <label className="pw-textarea-field">
                  Special Instructions
                  <textarea
                    rows={2}
                    value={specialInstructions}
                    onChange={(e) => setSpecialInstructions(e.target.value)}
                    placeholder="Field permits, satellite window restrictions, or delivery guidelines..."
                  />
                </label>
              </div>

              {/* 1. LOGISTICS COST SECTION */}
              <FlexibleCostSection
                sectionKey="logistics"
                title="Logistics Cost"
                description="Add unlimited logistics expense items with custom names and costs (e.g., Accommodation, Visa Fees, Air Tickets, Transportation, Food)."
                namePlaceholder="Enter logistics expense name (e.g., Accommodation, Visa Fees, Air Tickets...)"
                subtotalLabel="Logistics Cost Subtotal"
                currency={currency}
                items={logisticsCosts}
                onChange={setLogisticsCosts}
                formatMoney={formatMoney}
              />

              {/* 2. ADDITIONAL COST SECTION */}
              <FlexibleCostSection
                sectionKey="additional"
                title="Additional Cost"
                description="Add unlimited additional cost items with custom names and costs (e.g., Setup Cost, Security Charges, Internet Charges, or any custom expense)."
                namePlaceholder="Enter additional cost name (e.g., Setup Cost, Security Charges, Internet Charges...)"
                subtotalLabel="Additional Cost Subtotal"
                currency={currency}
                items={additionalCosts}
                onChange={setAdditionalCosts}
                formatMoney={formatMoney}
              />

              <div className="pw-finance-separation-note">
                <Info size={15} />
                <span>
                  Actual supplier rental payments, crew payment vouchers, employee salaries, and
                  client invoices remain managed inside the Finance module and are never duplicated
                  during resource selection or booking.
                </span>
              </div>

              <div className="pw-section-footer">
                <button
                  type="button"
                  className="button button-secondary pw-btn"
                  onClick={() => setActiveSection("schedule")}
                >
                  <ArrowLeft size={14} /> Resource Schedule
                </button>
                <div className="pw-footer-cta-group">
                  <button
                    type="button"
                    className="button button-secondary pw-btn"
                    onClick={() => handlePersist("save_draft")}
                    disabled={busyAction !== null}
                  >
                    <Save size={14} /> Save Draft
                  </button>
                  <button
                    type="button"
                    className="button button-primary pw-btn"
                    onClick={() => handlePersist("submit")}
                    disabled={busyAction !== null}
                  >
                    <Send size={14} /> Submit for Approval
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Right Persistent Cohesive Summary Rail */}
        <aside className="pw-summary-rail" aria-label="Live project summary">
          <div className="pw-summary-card">
            <span className="pw-kicker">Live Financial Summary</span>
            <h3>Quoted Breakdown</h3>
            <dl className="pw-summary-list tabular-nums">
              <div>
                <dt>Original Resource Selling</dt>
                <dd>{formatMoney(financials.originalResourceSelling, currency)}</dd>
              </div>
              <div>
                <dt>
                  Rest Period Deduction
                  {financials.restDays > 0 ? ` (${financials.restDays}d)` : ""}
                </dt>
                <dd className={financials.restDeductionAmount > 0 ? "pw-rest-deduct-val" : ""}>
                  {financials.restDeductionAmount > 0
                    ? `-${formatMoney(financials.restDeductionAmount, currency)}`
                    : formatMoney(0, currency)}
                </dd>
              </div>
              <div>
                <dt>Net Resource Selling</dt>
                <dd>{formatMoney(financials.netResourceSelling, currency)}</dd>
              </div>
              <div className="pw-summary-subrow">
                <dt>Staff (Net)</dt>
                <dd>{formatMoney(financials.staffSelling, currency)}</dd>
              </div>
              <div className="pw-summary-subrow">
                <dt>Equipment (Net)</dt>
                <dd>{formatMoney(financials.equipmentSelling, currency)}</dd>
              </div>
              <div>
                <dt>Services</dt>
                <dd>{formatMoney(financials.servicesSelling, currency)}</dd>
              </div>
              <div>
                <dt>Copyrights &amp; Supplies</dt>
                <dd>
                  {formatMoney(financials.copyrightsSelling + financials.suppliesSelling, currency)}
                </dd>
              </div>
              <div>
                <dt>Discount ({financials.discountPercent}%)</dt>
                <dd>-{formatMoney(financials.discountAmount, currency)}</dd>
              </div>
              <div>
                <dt>Project Total Without Fees</dt>
                <dd>{formatMoney(financials.subtotalWithoutFees, currency)}</dd>
              </div>
              <div>
                <dt>Additional Fees</dt>
                <dd>{formatMoney(financials.additionalFees, currency)}</dd>
              </div>
              <div>
                <dt>Project Total With Fees</dt>
                <dd>{formatMoney(financials.totalWithFees, currency)}</dd>
              </div>
              <div>
                <dt>Tax ({financials.taxPercent}%)</dt>
                <dd>{formatMoney(financials.taxAmount, currency)}</dd>
              </div>
              <div>
                <dt>Existing Cost Sections</dt>
                <dd>{formatMoney(financials.existingSectionsTotal, currency)}</dd>
              </div>
              <div>
                <dt>Logistics Cost Subtotal</dt>
                <dd>{formatMoney(financials.logisticsCostSubtotal, currency)}</dd>
              </div>
              <div>
                <dt>Additional Cost Subtotal</dt>
                <dd>{formatMoney(financials.additionalCostSubtotal, currency)}</dd>
              </div>
            </dl>
            <div className="pw-summary-total tabular-nums">
              <span>Grand Total</span>
              <strong>{formatMoney(financials.quotedTotal, currency)}</strong>
            </div>
            <div className="pw-profit-grid tabular-nums">
              <div>
                <small>Total Cost</small>
                <strong>{formatMoney(financials.totalCost, currency)}</strong>
              </div>
              <div>
                <small>Est. Profit ({financials.profitMarginPercent}%)</small>
                <strong className={financials.estimatedProfit >= 0 ? "pos" : "neg"}>
                  {formatMoney(financials.estimatedProfit, currency)}
                </strong>
              </div>
            </div>
          </div>

          <div className="pw-summary-card">
            <span className="pw-kicker">Allocated Summary</span>
            <h3>Selected Resources</h3>
            <div className="pw-resource-counts tabular-nums">
              <div>
                <UserRound size={14} />
                <span>Staff</span>
                <strong>{staffCount}</strong>
              </div>
              <div>
                <Package size={14} />
                <span>Equipment</span>
                <strong>{equipCount}</strong>
              </div>
              <div>
                <Clapperboard size={14} />
                <span>Services</span>
                <strong>{serviceCount}</strong>
              </div>
            </div>
            <p className="pw-hold-explain">
              <DollarSign size={13} /> Exchange rate: 1 USD = {exchangeRate} AFN. Original line
              currencies are preserved per booking.
            </p>
          </div>
        </aside>
      </div>
    </section>
  );
}
