"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  Bell,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  FileText,
  GanttChartSquare,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Search,
  ReceiptText,
  ShieldCheck,
  Users,
  Wallet,
  HardDrive,
  ListTodo,
  CalendarClock,
  ClipboardCheck,
  UserCheck,
  BellRing,
  UserCircle,
  Package,
  Settings2,
  X,
  Contact,
  CircleDollarSign,
  CalendarCheck2,
  Clapperboard,
} from "lucide-react";
import {
  Approval,
  Client,
  Invoice,
  Notification,
  Project,
  ProjectProgressStatus,
  Quotation,
  QuotationItem,
  RateCardTemplate,
  Role,
  User,
} from "../lib/types";
import {
  CatalogResourceOption,
  ProjectActivityRecord,
  ProjectDocumentRecord,
  ProjectRecordBundle,
  ProjectResourceAllocation,
  ResourceConflictItem,
} from "../lib/project-types";
import {
  defaultNotifications,
  notificationStorageKey,
  clientsSeed,
  projectsSeed,
  quotationSeed,
  invoiceSeed,
  readNotifications,
  users,
} from "../lib/dummy-data/mock-data";
import { PageHeader } from "./common/PageHeader";
import { ProjectTable } from "./projects/ProjectTable";
import { ProjectDialog } from "./projects/ProjectDialog";
import { ProjectDetailModal } from "./projects/ProjectDetailModal";
import { ProjectCalendar } from "./calendar/ProjectCalendar";
import { DashboardHome } from "./dashboard/DashboardHome";
import { CeoDashboardHome } from "./dashboard/CeoDashboardHome";
import { CeoApprovals } from "./ceo/CeoApprovals";
import { FinancePage } from "./finance/FinancePage";
import { InvoicePage } from "./finance/InvoicePage";
import { QuotationManagement } from "./finance/QuotationManagement";
import { PaymentsPage } from "./finance/PaymentsPage";
import { ExpensesPage } from "./finance/ExpensesPage";
import { SalariesPage } from "./finance/SalariesPage";
import { EquipmentRentalPage } from "./finance/EquipmentRentalPage";
import { CrewPaymentsPage } from "./finance/CrewPaymentsPage";
import { EmployeesPage } from "./employees/EmployeesPage";
import { ModulePage } from "./modules/ModulePage";
import { TechnicalEmployeePage } from "./technical/TechnicalEmployeePage";
import { AdministrationEmployeePage } from "./employees/AdministrationEmployeePage";
import { OperationsTasksPage } from "./operations/OperationsTasksPage";
import { FinanceDashboard } from "./finance/FinanceDashboard";
import { ProductionPage, ProjectCreationView } from "./production/ProductionPage";
import { ProjectWorkspaceSubmitResult } from "./production/ProjectWorkspace";
import { ProjectsOverviewAnalytics } from "./production/ProjectsOverviewAnalytics";
import { RateCardPage } from "./production/RateCardPage";
import { AdministrationPage } from "./administration/AdministrationPage";
import { ClientManagementPage } from "./clients/ClientManagementPage";
import { EquipmentManagementPage } from "./equipment/EquipmentManagementPage";
import { EquipmentProvider, useEquipmentWorkspace } from "../lib/context/EquipmentContext";
import { CrewProvider, useCrewWorkspace } from "../lib/context/CrewContext";
import { StaffManagementPage } from "./staff/StaffManagementPage";
import { ServicesManagementPage } from "./services/ServicesManagementPage";
import { RemindersPage } from "./reminders/RemindersPage";
import { buildInitialServicesWorkspaceState } from "../lib/services-seed";
import { computeAllocationLineTotals, round2 } from "../lib/project-logic";
import { safeParseJson } from "../lib/safe-json";
import { EmployeeTasksWorkspace } from "./tasks/EmployeeTasksWorkspace";
import { TaskNotificationRecord } from "../lib/tasks-types";
import { buildTaskActorHeaders, formatTaskTimestamp } from "../lib/task-client";

const nav = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "Production", icon: ClipboardList },
  { label: "Clients", icon: Contact },
  { label: "Assignments", icon: Users },
  { label: "Employees", icon: CalendarDays },
  { label: "Finance", icon: Wallet },
  { label: "Expenses", icon: ReceiptText },
  { label: "Documents", icon: FileText },
  { label: "Reports", icon: BarChart3 },
];

const operationsNav = nav
  .filter(
    (item) =>
      item.label !== "Expenses" &&
      item.label !== "Documents" &&
      item.label !== "Reports",
  )
  .map((item) =>
    item.label === "Assignments" ? { ...item, label: "Tasks", icon: ListTodo } : item,
  );

const ceoNav = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "Production", icon: ClipboardList },
  { label: "Clients", icon: Contact },
  { label: "Project Approvals", icon: CheckCircle2 },
  { label: "Notifications", icon: Bell },
  { label: "Employees", icon: CalendarDays },
  { label: "Finance", icon: Wallet },
  { label: "Reports", icon: BarChart3 },
];

const technicalNav = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "My Projects", icon: ClipboardList },
  { label: "Clients", icon: Contact },
  { label: "My Tasks", icon: ListTodo },
  { label: "My Schedule", icon: CalendarClock },
  { label: "Equipment & Resources", icon: HardDrive },
  { label: "Attendance", icon: UserCheck },
  { label: "Leave Requests", icon: ClipboardCheck },
  { label: "Notifications", icon: BellRing },
  { label: "My Profile", icon: UserCircle },
];

const financeNav = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "My Tasks", icon: ListTodo },
  { label: "Clients", icon: Contact },
  { label: "Payments", icon: Wallet },
  { label: "Expenses", icon: ClipboardCheck },
  { label: "Salaries", icon: DollarSign },
  { label: "External Supplier Payables", icon: Package },
  { label: "Freelancer & Crew Payables", icon: UserCheck },
  { label: "Production", icon: ClipboardList },
  { label: "Documents", icon: FileText },
  { label: "Reports", icon: BarChart3 },
];

const administratorNav = [
  { label: "Dashboard",              icon: LayoutDashboard },
  { label: "My Tasks",               icon: ListTodo },
  { label: "Clients",                icon: Contact },
  { label: "User Management",        icon: Users },
  { label: "Roles & Permissions",    icon: ShieldCheck },
  { label: "Department Management",  icon: ClipboardList },
  { label: "Notifications",          icon: Bell },
  { label: "Audit Logs",             icon: BarChart3 },
  { label: "Documents & Templates",  icon: FileText },
  { label: "System Settings",        icon: ClipboardCheck },
  { label: "Backup & System Health", icon: HardDrive },
];

const RATE_CARD_TEMPLATES_KEY = "cmcs-rate-card-templates";

const administrationEmployeeNav = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "My Tasks", icon: ListTodo },
  { label: "Clients", icon: Contact },
  { label: "Administrative Tasks", icon: ClipboardList },
  { label: "Employees", icon: Users },
  { label: "Documents & Records", icon: FileText },
  { label: "Assets & Inventory", icon: Package },
  { label: "Office Maintenance", icon: Settings2 },
  { label: "Meetings & Schedule", icon: CalendarDays },
  { label: "Requests", icon: ClipboardCheck },
  { label: "Notifications", icon: BellRing },
  { label: "My Profile", icon: UserCircle },
];

const productionNav = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "My Tasks", icon: ListTodo },
  { label: "Production", icon: ClipboardList },
  { label: "Quotations", icon: FileText },
  { label: "Clients", icon: Contact },
  { label: "Attendance", icon: UserCheck },
];

const resourceTabs = ["Client", "Staff", "Equipment", "Services"] as const;
type ResourceTab = (typeof resourceTabs)[number];
const resourceMeta: Record<
  ResourceTab,
  { icon: typeof Contact; description: string; subtitle: string }
> = {
  Client: {
    icon: Contact,
    description: "Manage client relationships and project contacts.",
    subtitle: "CRM & accounts",
  },
  Staff: {
    icon: Users,
    description: "Coordinate staff records and resource availability.",
    subtitle: "Crew & roster",
  },
  Equipment: {
    icon: Package,
    description: "Track production assets, value and availability.",
    subtitle: "Fleet & rentals",
  },
  Services: {
    icon: Clapperboard,
    description:
      "Manage video editing, satellite uplinks, live broadcast and studio services.",
    subtitle: "Media catalog",
  },
};

function ResourcesWorkspaceTabs({
  resourceTab,
  onSelectTab,
  clientCount,
}: {
  resourceTab: ResourceTab;
  onSelectTab: (tab: ResourceTab) => void;
  clientCount: number;
}) {
  const { state } = useEquipmentWorkspace();
  const { staff } = useCrewWorkspace();
  const [servicesCount, setServicesCount] = useState<number>(
    () => buildInitialServicesWorkspaceState().services.length,
  );

  useEffect(() => {
    const syncServicesCount = () => {
      try {
        const raw = window.localStorage.getItem("cmcs-services-workspace-v1");
        if (!raw) return;
        const parsed = JSON.parse(raw) as { services?: unknown[] };
        if (Array.isArray(parsed?.services)) {
          setServicesCount(parsed.services.length);
        }
      } catch {
        // Keep seeded default count when storage is unavailable
      }
    };
    syncServicesCount();
    window.addEventListener("storage", syncServicesCount);
    return () => window.removeEventListener("storage", syncServicesCount);
  }, [resourceTab]);

  const dynamicCounts: Record<ResourceTab, string> = {
    Client: `${clientCount}`,
    Staff: `${staff.length}`,
    Equipment: `${state.internalEquipment.length}`,
    Services: `${servicesCount}`,
  };

  return (
    <div className="resources-tabs" role="tablist" aria-label="Resource categories">
      {resourceTabs.map((tab) => {
        const Icon = resourceMeta[tab].icon;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={resourceTab === tab}
            className={resourceTab === tab ? "selected" : ""}
            onClick={() => onSelectTab(tab)}
          >
            <Icon size={15} />
            <span className="res-tab-copy">
              <strong>{tab}</strong>
              <em>{resourceMeta[tab].subtitle}</em>
            </span>
            <small>{dynamicCounts[tab]}</small>
          </button>
        );
      })}
    </div>
  );
}

function bundleToQuotation(bundle: ProjectRecordBundle, actorName: string): Quotation {
  const { project, allocations } = bundle;
  const projectCurrency = project.currency ?? "USD";
  const projectExchangeRate = project.exchangeRate ?? 70;
  const activeLines = allocations.filter(
    (a) => a.bookingStatus !== "Released" && a.bookingStatus !== "Cancelled",
  );
  const items: QuotationItem[] = activeLines.map((line, index) => {
    const totals = computeAllocationLineTotals(line, projectCurrency, projectExchangeRate);
    const qty = Math.max(0.5, Number(line.quantity) || 1);
    const days = Math.max(1, totals.multiplier);
    const unitPrice = round2(totals.lineSellingProject / (qty * days));
    return {
      id: line.id,
      itemNo: String(index + 1),
      category: line.resourceType,
      subcategory: line.assignedFunction,
      description: `${line.resourceLabel} (${line.startDateTime.slice(0, 10)} to ${line.endDateTime.slice(0, 10)})`,
      quantity: qty,
      days,
      unitPrice,
      taxRate: line.taxPercent ?? project.taxPercent ?? 0,
    };
  });

  if ((project.additionalSuppliesSelling ?? 0) > 0) {
    items.push({
      id: `${project.id}-supplies`,
      itemNo: String(items.length + 1),
      category: "Supplies",
      subcategory: "Production Supplies",
      description: "Production Supplies & Logistics",
      quantity: 1,
      days: 1,
      unitPrice: round2(project.additionalSuppliesSelling ?? 0),
      taxRate: project.taxPercent ?? 0,
    });
  }

  return {
    id: project.quotationId ?? `QTN-${project.id.replace("PRJ-", "")}`,
    projectId: project.id,
    project: project.name,
    vendor: project.client,
    amount: project.budget ?? project.sellingAmount ?? 0,
    submittedBy: project.owner || actorName,
    submitted: project.createdAt ?? project.start,
    status: project.approvalStatus ?? "Draft",
    contactPerson: project.clientContactPerson,
    customerDetails: project.client,
    paymentTerm: project.paymentTerms ?? "30 days",
    validity: project.validity ?? "One Month",
    notes: project.financialNotes,
    currency: projectCurrency,
    mediaRights: project.additionalCopyrightsSelling ?? 0,
    discount: project.discount ?? 0,
    discountType: "fixed",
    additionalFees: project.additionalFees ?? 0,
    taxRate: project.taxPercent ?? 0,
    taxAmount: project.tax ?? 0,
    restDays: project.restDays ?? 0,
    restDeductionAmount: project.restDeductionAmount ?? 0,
    originalResourceSellingAmount: project.originalResourceSellingAmount ?? 0,
    netResourceSellingAmount: project.netResourceSellingAmount ?? 0,
    logisticsCosts: project.logisticsCosts ?? [],
    logisticsCostSubtotal: project.logisticsCostSubtotal ?? 0,
    additionalCosts: project.additionalCosts ?? [],
    additionalCostSubtotal: project.additionalCostSubtotal ?? 0,
    total: project.budget ?? project.sellingAmount ?? 0,
    items,
  };
}

export function Dashboard({
  user,
  onLogout,
}: {
  user: User;
  onLogout: () => void;
}) {
  const role =
    (Object.keys(users) as Role[]).find(
      (key) => users[key].email === user.email,
    ) ?? "employee";
  const [projects, setProjects] = useState<Project[]>(projectsSeed);
  const [toast, setToast] = useState("");

  const notify = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast(""), 2800);
  }, []);

  return (
    <EquipmentProvider role={role} actorName={user.name} projects={projects} onNotify={notify}>
      <CrewProvider role={role} actorName={user.name} onNotify={notify}>
        <DashboardContent
          user={user}
          role={role}
          projects={projects}
          setProjects={setProjects}
          toast={toast}
          notify={notify}
          onLogout={onLogout}
        />
      </CrewProvider>
    </EquipmentProvider>
  );
}

function DashboardContent({
  user,
  role,
  projects,
  setProjects,
  toast,
  notify,
  onLogout,
}: {
  user: User;
  role: Role;
  projects: Project[];
  setProjects: React.Dispatch<React.SetStateAction<Project[]>>;
  toast: string;
  notify: (text: string) => void;
  onLogout: () => void;
}) {
  const { refreshWorkspace: refreshEquipmentWorkspace } = useEquipmentWorkspace();
  const { refreshWorkspace: refreshCrewWorkspace } = useCrewWorkspace();

  const isCeo = role === "ceo";
  const isHoo = role === "hoo";
  const isFinance = role === "finance";
  const isTechnical = role === "technical";
  const isProduction = role === "production";
  const isAdministrator = role === "admin";
  const isAdministrationEmployee = role === "administrationEmployee";
  const [active, setActive] = useState("Dashboard");
  const [productionView, setProductionView] = useState<
    | "Projects"
    | "Project Calendar"
    | "Rate Card"
    | "Quotations"
    | "Invoices"
  >("Projects");
  const [showProjectWorkspace, setShowProjectWorkspace] = useState(false);
  const [resourceTab, setResourceTab] = useState<ResourceTab>("Equipment");
  const [clients, setClients] = useState<Client[]>(clientsSeed);
  const [projectAllocations, setProjectAllocations] = useState<ProjectResourceAllocation[]>([]);
  const [projectDocuments, setProjectDocuments] = useState<ProjectDocumentRecord[]>([]);
  const [projectActivityLogs, setProjectActivityLogs] = useState<ProjectActivityRecord[]>([]);
  const [resourceCatalog, setResourceCatalog] = useState<CatalogResourceOption[]>([]);
  const [customFilter, setCustomFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<"new" | null>(null);
  const [selected, setSelected] = useState<Project | null>(null);
  const [financeProjectId, setFinanceProjectId] = useState<string | null>(null);
  const [invoiceProjectId, setInvoiceProjectId] = useState<string | null>(null);
  const [createdQuotations, setCreatedQuotations] = useState<Quotation[]>([]);
  const [rateCardTemplates, setRateCardTemplates] = useState<RateCardTemplate[]>([]);
  const [workspaceEdit, setWorkspaceEdit] = useState<{
    project: Project;
    quotation?: Quotation;
  } | null>(null);
  const [approvals, setApprovals] = useState<
    Record<string, { status: Approval; comment: string }>
  >({});
  const [notifications, setNotifications] =
    useState<Notification[]>(defaultNotifications);
  const [quotationApprovals, setQuotationApprovals] = useState<
    Record<string, { status: string; comment: string }>
  >({});
  const [mobile, setMobile] = useState(false);
  const [taskNotifications, setTaskNotifications] = useState<TaskNotificationRecord[]>([]);
  const [taskUnreadCount, setTaskUnreadCount] = useState(0);
  const [showNotifPopover, setShowNotifPopover] = useState(false);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);

  const loadTaskNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/tasks/notifications", {
        cache: "no-store",
        headers: buildTaskActorHeaders(user, role),
      });
      if (!res.ok) return;
      const json = await safeParseJson<{
        success?: boolean;
        data?: { notifications?: TaskNotificationRecord[]; unreadCount?: number };
      }>(res);
      if (json?.success && json.data) {
        setTaskNotifications(json.data.notifications ?? []);
        setTaskUnreadCount(json.data.unreadCount ?? 0);
      }
    } catch {
      // Ignore transient notification poll failures
    }
  }, [user, role]);

  useEffect(() => {
    void loadTaskNotifications();
    const interval = window.setInterval(() => {
      void loadTaskNotifications();
    }, 15000);
    const onUpdated = () => {
      void loadTaskNotifications();
    };
    window.addEventListener("cmcs-tasks-updated", onUpdated);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("cmcs-tasks-updated", onUpdated);
    };
  }, [loadTaskNotifications]);

  async function markTaskNotificationsRead(notificationId?: string) {
    try {
      const res = await fetch("/api/tasks/notifications", {
        method: "PATCH",
        headers: buildTaskActorHeaders(user, role),
        body: JSON.stringify(notificationId ? { notificationId } : {}),
      });
      const json = await safeParseJson<{
        success?: boolean;
        data?: { notifications?: TaskNotificationRecord[]; unreadCount?: number };
      }>(res);
      if (json?.success && json.data) {
        setTaskNotifications(json.data.notifications ?? []);
        setTaskUnreadCount(json.data.unreadCount ?? 0);
      }
    } catch {
      // Ignore error
    }
  }

  const loadProjectsWorkspace = useCallback(async () => {
    try {
      const res = await fetch("/api/projects", { cache: "no-store" });
      if (!res.ok) return;
      const json = await safeParseJson<{
        success?: boolean;
        data?: {
          projects?: Project[];
          allocations?: ProjectResourceAllocation[];
          documents?: ProjectDocumentRecord[];
          activityLogs?: ProjectActivityRecord[];
          resourceCatalog?: CatalogResourceOption[];
          clients?: Client[];
        };
      }>(res);
      if (!json?.success || !json.data) return;

      const nextProjects = json.data.projects ?? [];
      if (nextProjects.length > 0) {
        setProjects(nextProjects);
        setSelected((prev) =>
          prev ? nextProjects.find((p) => p.id === prev.id) ?? prev : null,
        );
        setApprovals((prev) => {
          const next = { ...prev };
          for (const p of nextProjects) {
            if (p.approvalStatus === "Under Review" && !next[p.id]) {
              next[p.id] = { status: "Pending approval", comment: "" };
            } else if (p.approvalStatus === "Approved") {
              next[p.id] = { status: "Approved", comment: next[p.id]?.comment ?? "" };
            } else if (p.approvalStatus === "Rejected") {
              next[p.id] = { status: "Rejected", comment: next[p.id]?.comment ?? "" };
            } else if (p.approvalStatus === "Changes Requested") {
              next[p.id] = {
                status: "Changes Requested",
                comment: p.revisionComments?.[0] ?? next[p.id]?.comment ?? "",
              };
            }
          }
          return next;
        });
      }
      if (Array.isArray(json.data.allocations)) {
        setProjectAllocations(json.data.allocations);
        const seedQuoteProjectIds = new Set(quotationSeed.map((q) => q.projectId));
        const loadedAllocs = json.data.allocations;
        const derivedQuotations = nextProjects
          .filter(
            (p) =>
              !seedQuoteProjectIds.has(p.id) ||
              loadedAllocs.some((a) => a.projectId === p.id) ||
              (p.restDeductionAmount ?? 0) > 0 ||
              (p.logisticsCosts?.length ?? 0) > 0 ||
              (p.additionalCosts?.length ?? 0) > 0 ||
              (p.logisticsCostSubtotal ?? 0) > 0 ||
              (p.additionalCostSubtotal ?? 0) > 0,
          )
          .map((p) =>
            bundleToQuotation(
              {
                project: p,
                allocations: loadedAllocs.filter((a) => a.projectId === p.id),
                documents: [],
                activityLogs: [],
              },
              user.name,
            ),
          );
        if (derivedQuotations.length > 0) {
          setCreatedQuotations((prev) => {
            const byProj = new Map<string, Quotation>();
            for (const q of prev) byProj.set(q.projectId, q);
            for (const q of derivedQuotations) byProj.set(q.projectId, q);
            return Array.from(byProj.values());
          });
        }
      }
      if (Array.isArray(json.data.documents)) {
        setProjectDocuments(json.data.documents);
      }
      if (Array.isArray(json.data.activityLogs)) {
        setProjectActivityLogs(json.data.activityLogs);
      }
      if (Array.isArray(json.data.resourceCatalog)) {
        setResourceCatalog(json.data.resourceCatalog);
      }
      if (Array.isArray(json.data.clients) && json.data.clients.length > 0) {
        setClients(json.data.clients);
        window.localStorage.setItem("cmcs-clients", JSON.stringify(json.data.clients));
      }
    } catch (error) {
      console.error("Failed to load projects workspace:", error);
    }
  }, [setProjects]);

  const refreshAllProjectData = useCallback(async () => {
    await Promise.all([
      loadProjectsWorkspace(),
      refreshCrewWorkspace(),
      refreshEquipmentWorkspace(),
    ]);
  }, [loadProjectsWorkspace, refreshCrewWorkspace, refreshEquipmentWorkspace]);

  useEffect(() => {
    setNotifications([...defaultNotifications, ...readNotifications()]);
    const storedRateCardTemplates = window.localStorage.getItem(RATE_CARD_TEMPLATES_KEY);
    if (storedRateCardTemplates) {
      try {
        const parsed = JSON.parse(storedRateCardTemplates) as Partial<RateCardTemplate>[];
        const today = new Date().toISOString().slice(0, 10);
        setRateCardTemplates(
          parsed.map((template, index) => ({
            id: template.id ?? `RAT-${Date.now()}-${index}`,
            name: template.name ?? "Untitled template",
            functions: template.functions ?? [],
            resourceKeys: template.resourceKeys ?? Object.keys(template.rates ?? {}),
            rates: template.rates ?? {},
            createdAt: template.createdAt ?? today,
            updatedAt: template.updatedAt ?? template.createdAt ?? today,
            validity: template.validity ?? "30 days",
          })),
        );
      } catch (error) {
        console.error("Failed to restore saved rate card templates:", error);
        window.localStorage.removeItem(RATE_CARD_TEMPLATES_KEY);
      }
    }
    const storedClients = window.localStorage.getItem("cmcs-clients");
    if (storedClients) {
      try {
        setClients(JSON.parse(storedClients) as Client[]);
      } catch (error) {
        console.error("Failed to restore saved clients:", error);
        window.localStorage.removeItem("cmcs-clients");
      }
    }
    void loadProjectsWorkspace();
  }, [loadProjectsWorkspace]);

  const filtered = useMemo(
    () =>
      projects.filter(
        (p) =>
          (customFilter === "All" ||
            (p.approvalStatus ??
              (p.status === "Rejected" ? "Rejected" : "Approved")) === customFilter) &&
          `${p.id} ${p.name} ${p.client} ${p.owner}`
            .toLowerCase()
            .includes(search.toLowerCase()),
      ),
    [projects, customFilter, search],
  );

  function persistClients(nextClients: Client[]) {
    setClients(nextClients);
    window.localStorage.setItem("cmcs-clients", JSON.stringify(nextClients));
  }

  function saveRateCardTemplate(template: RateCardTemplate) {
    const nextTemplates = [...rateCardTemplates, template];
    setRateCardTemplates(nextTemplates);
    window.localStorage.setItem(
      RATE_CARD_TEMPLATES_KEY,
      JSON.stringify(nextTemplates),
    );
    notify(`Rate card template "${template.name}" saved`);
  }

  function updateRateCardTemplate(template: RateCardTemplate) {
    const nextTemplates = rateCardTemplates.map((current) =>
      current.id === template.id ? template : current,
    );
    setRateCardTemplates(nextTemplates);
    window.localStorage.setItem(
      RATE_CARD_TEMPLATES_KEY,
      JSON.stringify(nextTemplates),
    );
    notify(`Rate card template "${template.name}" updated`);
  }

  function deleteRateCardTemplate(templateId: string) {
    const nextTemplates = rateCardTemplates.filter(
      (template) => template.id !== templateId,
    );
    setRateCardTemplates(nextTemplates);
    window.localStorage.setItem(
      RATE_CARD_TEMPLATES_KEY,
      JSON.stringify(nextTemplates),
    );
    notify("Rate card template deleted");
  }

  function createClientId() {
    const year = new Date().getFullYear();
    const nextNumber =
      clients.reduce((highest, client) => {
        const match = client.id.match(/(\d+)$/);
        return Math.max(highest, match ? Number(match[1]) : 0);
      }, 0) + 1;
    return `CLT-${year}-${String(nextNumber).padStart(4, "0")}`;
  }

  function syncClientToServer(client: Client) {
    void fetch("/api/clients", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-cmcs-role": role,
        "x-cmcs-actor": user.name,
      },
      body: JSON.stringify(client),
    })
      .then(() => loadProjectsWorkspace())
      .catch(() => {
        // Local storage copy already saved
      });
  }

  function saveClient(client: Client) {
    if (!isCeo && !isHoo) {
      return { ok: false, message: "Only the CEO and Head of Operations can manage clients." };
    }
    const duplicate = clients.some(
      (existing) =>
        existing.id !== client.id &&
        (existing.name.trim().toLowerCase() === client.name.trim().toLowerCase() ||
          (client.email &&
            existing.email.trim().toLowerCase() === client.email.trim().toLowerCase())),
    );
    if (duplicate) {
      return { ok: false, message: "A client with this name or email already exists." };
    }
    const savedClient = {
      ...client,
      id: client.id || createClientId(),
    };
    const exists = clients.some((existing) => existing.id === savedClient.id);
    persistClients(
      exists
        ? clients.map((existing) => (existing.id === savedClient.id ? savedClient : existing))
        : [savedClient, ...clients],
    );
    syncClientToServer(savedClient);
    return { ok: true };
  }

  function deleteClient(clientId: string) {
    if (!isCeo && !isHoo) {
      return { ok: false, message: "Only the CEO and Head of Operations can delete clients." };
    }
    if (projects.some((project) => project.clientId === clientId)) {
      return { ok: false, message: "This client has linked projects and cannot be deleted." };
    }
    persistClients(clients.filter((client) => client.id !== clientId));
    return { ok: true };
  }

  function createQuickClient(name: string) {
    if (!isCeo && !isHoo) return null;
    const normalizedName = name.trim();
    if (!normalizedName || clients.some((client) => client.name.toLowerCase() === normalizedName.toLowerCase())) {
      return null;
    }
    const client: Client = {
      id: createClientId(),
      name: normalizedName,
      contactPerson: "",
      phone: "",
      email: "",
      address: "",
      type: "Company",
      notes: "",
      createdAt: new Date().toISOString().slice(0, 10),
    };
    persistClients([client, ...clients]);
    syncClientToServer(client);
    return client;
  }

  async function createQuickClientFromWorkspace(
    clientInput: Omit<Client, "id" | "createdAt">,
  ): Promise<Client | null> {
    if (!isCeo && !isHoo && !isProduction && !isAdministrator) {
      notify("Your role cannot create CRM clients.");
      return null;
    }
    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-cmcs-role": role,
          "x-cmcs-actor": user.name,
        },
        body: JSON.stringify(clientInput),
      });
      const json = await safeParseJson<{
        success?: boolean;
        error?: string;
        data?: Client;
      }>(res);
      if (!res.ok || !json?.success || !json.data) {
        notify(json?.error || "Could not create CRM client.");
        return null;
      }
      const created = json.data;
      persistClients([created, ...clients.filter((c) => c.id !== created.id)]);
      notify(`CRM client "${created.name}" registered.`);
      return created;
    } catch {
      notify("Failed to register CRM client.");
      return null;
    }
  }

  function addNotification(notification: Omit<Notification, "id" | "time">) {
    const next: Notification = {
      ...notification,
      id: `NTF-${Date.now()}`,
      time: "Just now",
    };
    const updated = [...readNotifications(), next];
    window.localStorage.setItem(notificationStorageKey, JSON.stringify(updated));
    setNotifications([...defaultNotifications, ...updated]);
  }

  function saveProject(project: Project) {
    if (role === "ceo" || isFinance) {
      notify(
        isFinance
          ? "Finance accounts cannot create projects."
          : "CEO accounts have read-only project permissions.",
      );
      return;
    }
    const existing = projects.some((item) => item.id === project.id);
    const savedProject =
      existing &&
      isHoo &&
      project.approvalStatus === "Changes Requested"
        ? {
            ...project,
            approvalStatus: "Under Review" as const,
            submissionHistory: [
              ...(project.submissionHistory ?? []),
              { date: new Date().toISOString().slice(0, 10), status: "Under Review", actor: user.name },
            ],
          }
        : !existing && isHoo
          ? {
              ...project,
              approvalStatus: "Under Review" as const,
              progressStatus: "Upcoming" as const,
            }
          : project;
    setProjects((current) =>
      existing
        ? current.map((item) => (item.id === savedProject.id ? savedProject : item))
        : [savedProject, ...current],
    );
    if (!existing && role === "hoo") {
      setApprovals((current) => ({
        ...current,
        [savedProject.id]: { status: "Pending approval", comment: "" },
      }));
      addNotification({
        title: "New project requires approval",
        detail: `Head of Operations submitted ${savedProject.name}.`,
        kind: "Project approval",
        recipient: "ceo",
      });
    }
    setDialog(null);
    notify("Project saved successfully");
  }

  async function saveProjectBundle(
    payload: Record<string, unknown>,
    mode: "save_draft" | "submit" | "update",
  ): Promise<ProjectWorkspaceSubmitResult> {
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-cmcs-role": role,
          "x-cmcs-actor": user.name,
        },
        body: JSON.stringify(payload),
      });
      const json = await safeParseJson<{
        success?: boolean;
        error?: string;
        details?: ResourceConflictItem[];
        data?: ProjectRecordBundle;
      }>(res);
      if (!res.ok || !json?.success || !json.data) {
        const message = json?.error || "Could not save project.";
        notify(message);
        return {
          ok: false,
          error: message,
          conflicts: Array.isArray(json?.details) ? json.details : undefined,
        };
      }

      const bundle = json.data;
      const linkedQuotation = bundleToQuotation(bundle, user.name);
      setCreatedQuotations((current) => [
        linkedQuotation,
        ...current.filter(
          (item) =>
            item.id !== linkedQuotation.id &&
            item.projectId !== linkedQuotation.projectId,
        ),
      ]);

      if (mode === "submit") {
        setApprovals((current) => ({
          ...current,
          [bundle.project.id]: { status: "Pending approval", comment: "" },
        }));
        addNotification({
          title: "Project and quotation submitted",
          detail: `${bundle.project.id} (${bundle.project.name}) is under review with provisional resource holds.`,
          kind: "Project approval",
          recipient: "ceo",
        });
      }

      await refreshAllProjectData();

      if (mode === "save_draft") {
        setWorkspaceEdit({ project: bundle.project, quotation: linkedQuotation });
        notify(`Draft ${bundle.project.id} saved without holding resource capacity.`);
      } else if (mode === "submit") {
        setWorkspaceEdit(null);
        setShowProjectWorkspace(false);
        notify(`${bundle.project.id} submitted with provisional resource holds.`);
      } else {
        setWorkspaceEdit(null);
        setShowProjectWorkspace(false);
        notify(`${bundle.project.id} and ${linkedQuotation.id} updated.`);
      }
      return { ok: true, bundle };
    } catch {
      const msg = "Failed to connect to Projects API.";
      notify(msg);
      return { ok: false, error: msg };
    }
  }

  async function deleteProjectFromWorkspace(
    projectId: string,
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "DELETE",
        headers: {
          "x-cmcs-role": role,
          "x-cmcs-actor": user.name,
        },
      });
      const json = await safeParseJson<{ success?: boolean; error?: string }>(res);
      if (!res.ok || !json?.success) {
        const error = json?.error || "Could not delete project.";
        notify(error);
        return { ok: false, error };
      }
      await refreshAllProjectData();
      setWorkspaceEdit(null);
      setShowProjectWorkspace(false);
      notify(`Project ${projectId} deleted.`);
      return { ok: true };
    } catch {
      return { ok: false, error: "Failed to delete project." };
    }
  }

  async function updateApproval(project: Project, status: Approval, comment: string) {
    const action =
      status === "Approved"
        ? "approve"
        : status === "Rejected"
          ? "reject"
          : status === "Changes Requested"
            ? "request_changes"
            : "submit";

    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-cmcs-role": role,
          "x-cmcs-actor": user.name,
        },
        body: JSON.stringify(
          action === "submit"
            ? { action: "submit" }
            : { action, comment: comment.trim() },
        ),
      });
      const json = await safeParseJson<{
        success?: boolean;
        error?: string;
        data?: ProjectRecordBundle;
      }>(res);

      if (!res.ok || !json?.success || !json.data) {
        notify(json?.error || "Could not update project approval workflow.");
        return;
      }

      const bundle = json.data;
      const linkedQuotation = bundleToQuotation(bundle, user.name);
      setCreatedQuotations((current) => [
        linkedQuotation,
        ...current.filter(
          (item) =>
            item.id !== linkedQuotation.id &&
            item.projectId !== linkedQuotation.projectId,
        ),
      ]);
      setApprovals((current) => ({
        ...current,
        [project.id]: { status, comment },
      }));

      await refreshAllProjectData();

      if (status === "Approved" || status === "Rejected" || status === "Changes Requested") {
        addNotification({
          title: `Project ${status.toLowerCase()}`,
          detail: `${project.name} was ${status.toLowerCase()} by ${user.name}.`,
          kind: "Project update",
          recipient: "hoo",
        });
      }
      setSelected(null);
      notify(`Project ${status.toLowerCase()}.`);
    } catch {
      notify("Failed to reach server for project approval update.");
    }
  }

  async function updateProjectExecution(
    projectId: string,
    status: ProjectProgressStatus,
    progress: number,
  ) {
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-cmcs-role": role,
          "x-cmcs-actor": user.name,
        },
        body: JSON.stringify({
          action: "update_execution",
          status,
          progress,
        }),
      });
      const json = await safeParseJson<{ success?: boolean; error?: string }>(res);
      if (!res.ok || !json?.success) {
        notify(json?.error || "Could not update execution progress.");
        return;
      }
      await refreshAllProjectData();
      notify(`Execution stage updated to ${status} (${progress}%).`);
    } catch {
      notify("Failed to update execution stage.");
    }
  }

  async function addProjectDocumentHandler(
    projectId: string,
    doc: { title: string; documentType: string; fileRef: string },
  ): Promise<boolean> {
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-cmcs-role": role,
          "x-cmcs-actor": user.name,
        },
        body: JSON.stringify({
          action: "add_document",
          ...doc,
        }),
      });
      const json = await safeParseJson<{ success?: boolean; error?: string }>(res);
      if (!res.ok || !json?.success) {
        notify(json?.error || "Could not attach project document.");
        return false;
      }
      await refreshAllProjectData();
      notify(`Document "${doc.title}" attached.`);
      return true;
    } catch {
      notify("Failed to attach project document.");
      return false;
    }
  }

  function updateQuotation(id: string, status: string, comment: string) {
    setQuotationApprovals((current) => ({
      ...current,
      [id]: { status, comment },
    }));
    notify(`Quotation ${status.toLowerCase()}.`);
  }

  function notifyQuotationSubmission(quotation: Quotation, project: Project) {
    addNotification({
      title: "Quotation requires approval",
      detail: `${quotation.id} for ${project.name} was submitted by Finance.`,
      kind: "Quotation",
      recipient: "ceo",
    });
    addNotification({
      title: "Quotation ready for review",
      detail: `${quotation.id} for ${project.name} is ready for HOO review.`,
      kind: "Quotation",
      recipient: "hoo",
    });
  }

  function notifyInvoiceSubmission(invoice: Invoice, project: Project) {
    addNotification({
      title: "Invoice requires approval",
      detail: `${invoice.id} for ${project.name} was submitted by Finance.`,
      kind: "Invoice",
      recipient: "ceo",
    });
    notify(`${invoice.id} submitted for CEO review.`);
  }

  function notifyInvoiceRevision(
    invoice: Invoice,
    project: Project,
    comment: string,
  ) {
    addNotification({
      title: "Invoice revision requested",
      detail: `${invoice.id} for ${project.name} needs changes: ${comment}`,
      kind: "Invoice",
      recipient: "finance",
    });
    notify(`${invoice.id} revision request sent to Finance.`);
  }

  const visibleNotifications = notifications.filter(
    (notification) =>
      notification.recipient === "all" || notification.recipient === role,
  );

  const visibleNav = isTechnical
    ? technicalNav
    : isAdministrationEmployee
      ? administrationEmployeeNav
    : isAdministrator
      ? administratorNav
    : isCeo
    ? ceoNav
    : isHoo
      ? operationsNav
    : isFinance
      ? financeNav
    : isProduction
      ? productionNav
    : nav
        .filter((item) => item.label !== "Expenses")
        .concat({ label: "My Tasks", icon: ListTodo });
  const showResources = isCeo || isHoo;
  const navigationItems = [
    ...(showResources
      ? visibleNav
        .filter((item) => item.label !== "Clients")
        .concat({ label: "Resources", icon: Package })
      : visibleNav),
  ];
  if (!navigationItems.some((item) => item.label === "Reminders")) {
    navigationItems.push({ label: "Reminders", icon: CalendarCheck2 });
  }

  return (
      <div className={"app-shell is-visible " + (isHoo ? "heo-shell" : "")}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <aside
        id="main-navigation"
        className={
          "sidebar " +
          (isHoo ? "heo-sidebar " : "") +
          (mobile ? "mobile-open" : "")
        }
      >
        <div className="brand">
          <div className="brand-mark">
            <img src="/assets/chinar-logo.png" alt="CMCS" />
          </div>
          <div>
            <strong>CMCS</strong>
            <span>Management workspace</span>
          </div>
          <button
            className="sidebar-close icon-button"
            onClick={() => setMobile(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>
        <div className={isHoo ? "heo-role-badge" : "role-chip"}>
          <ShieldCheck size={14} />{" "}
          {isHoo ? "HEO CONTROL CENTRE" : user.role}
        </div>
        <nav className="primary-nav" aria-label="Primary navigation">
          {navigationItems.map(({ label, icon: Icon }) => (
            <button
              key={label}
              className={"nav-item " + (active === label ? "active" : "")}
              aria-current={active === label ? "page" : undefined}
              onClick={() => {
                if (label === "Quotations") {
                  setProductionView("Quotations");
                  setActive("Production");
                } else {
                  setActive(label);
                  if (label === "Production") setProductionView("Projects");
                }
                setMobile(false);
              }}
            >
              <Icon size={17} />
              {label}
              {label === "Project Approvals" && (
                <span className="nav-count">
                  {Object.values(approvals).filter(
                    (item) => item.status === "Pending approval",
                  ).length}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="user-mini">
            <div className="avatar">
              {user.firstName.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <strong>{user.name}</strong>
              <span>{user.role}</span>
            </div>
            <button className="icon-button" onClick={onLogout} aria-label="Log out">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
      {mobile && (
        <button
          className="sidebar-backdrop"
          onClick={() => setMobile(false)}
          aria-label="Close navigation"
        />
      )}
      <main className="main-content" id="main-content">
        <header className="topbar">
          <button
            className="menu-button"
            onClick={() => setMobile(true)}
            aria-label="Open navigation"
            aria-expanded={mobile}
            aria-controls="main-navigation"
          >
            <Menu size={20} />
          </button>
          <div className="breadcrumbs">
            <span>CMCS workspace</span>
            <b>/</b>
            <strong>{active}</strong>
          </div>
          <div className="topbar-actions">
            <div className="topbar-notif-wrap">
              <button
                type="button"
                className="topbar-notif-btn"
                aria-label={`Task notifications${taskUnreadCount ? ` (${taskUnreadCount} unread)` : ""}`}
                aria-expanded={showNotifPopover}
                onClick={() => setShowNotifPopover((prev) => !prev)}
              >
                <Bell size={16} />
                {taskUnreadCount > 0 && (
                  <span className="topbar-notif-badge tabular-nums">
                    {taskUnreadCount > 99 ? "99+" : taskUnreadCount}
                  </span>
                )}
              </button>
              {showNotifPopover && (
                <div className="topbar-notif-popover" role="dialog" aria-label="Task notifications">
                  <div className="topbar-notif-head">
                    <div>
                      <strong>Task Notifications</strong>
                      <small className="tabular-nums">
                        {taskUnreadCount} unread
                      </small>
                    </div>
                    <div className="topbar-notif-head-actions">
                      {taskUnreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void markTaskNotificationsRead()}
                        >
                          Mark all read
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Close notifications"
                        onClick={() => setShowNotifPopover(false)}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="topbar-notif-list">
                    {taskNotifications.slice(0, 12).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`topbar-notif-item ${!item.read ? "is-unread" : ""}`}
                        onClick={() => {
                          if (!item.read) {
                            void markTaskNotificationsRead(item.id);
                          }
                          setShowNotifPopover(false);
                          setFocusedTaskId(item.taskId);
                          setActive(isHoo ? "Tasks" : "My Tasks");
                        }}
                      >
                        <div className="topbar-notif-item-top">
                          <strong>{item.title}</strong>
                          <time className="tabular-nums">
                            {formatTaskTimestamp(item.createdAt)}
                          </time>
                        </div>
                        <p>{item.detail}</p>
                      </button>
                    ))}
                    {taskNotifications.length === 0 && (
                      <div className="topbar-notif-empty">
                        <BellRing size={20} />
                        <span>No task notifications yet.</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
            <span className="topbar-role-context">
              <ShieldCheck size={14} />
              <span>{user.role}</span>
            </span>
            <div className="topbar-user-pill" title={`${user.name} (${user.role})`}>
              <span className="topbar-user-avatar" aria-hidden="true">
                {user.firstName.slice(0, 2).toUpperCase()}
              </span>
              <span className="topbar-user-name">{user.name}</span>
            </div>
          </div>
        </header>
        <div className="page-content">
          {active === "Dashboard" &&
            (isTechnical ? (
              <TechnicalEmployeePage
                active={active}
                user={user}
                projects={projects}
                onNotify={notify}
              />
            ) : isAdministrationEmployee ? (
              <AdministrationEmployeePage active={active} user={user} onNotify={notify} />
            ) : isCeo || isHoo ? (
              <CeoDashboardHome
                projects={projects}
                notifications={visibleNotifications}
                onNavigate={setActive}
                onSelect={setSelected}
              />
            ) : isFinance ? (
              <FinanceDashboard
                projects={projects}
                onNotify={notify}
                onNavigate={(section, view) => {
                  // Map view-based navigation to the new individual sidebar sections
                  if (view === "quotations") {
                    setProductionView("Quotations");
                    setActive("Production");
                  } else if (view === "invoices") {
                    setProductionView("Invoices");
                    setActive("Production");
                  } else if (view === "payments") {
                    setActive("Payments");
                  } else if (view === "expenses") {
                    setActive("Expenses");
                  } else {
                    setActive(section);
                  }
                }}
              />
            ) : isProduction ? (
              <ProductionPage
                active="Dashboard"
                user={user}
                projects={projects}
                onNotify={notify}
              />
            ) : isAdministrator ? (
              <AdministrationPage
                active="Dashboard"
                user={user}
                onNotify={notify}
                onNavigate={setActive}
              />
            ) : (
              <DashboardHome
                projects={projects}
                onNavigate={setActive}
                onSelect={setSelected}
                createLabel={
                  isHoo ? undefined : isFinance ? undefined : "New project"
                }
                showExecutiveInsights={!isHoo}
              />
            ))}
          {active === "Project Approvals" && (
            <CeoApprovals
              projects={projects}
              approvals={approvals}
              onSubmit={updateApproval}
              onSelect={setSelected}
            />
          )}
          {active === "Payments" && (
            <PaymentsPage
              projects={projects}
              canManage={isFinance}
            />
          )}
          {/* ── CEO/other roles: combined Finance tab ── */}
          {active === "Finance" && (
            <FinancePage
              projects={projects}
              onNotify={notify}
              role={role}
            />
          )}
          {active === "Resources" && showResources && (
            <section className="page-section resources-page">
              <PageHeader
                eyebrow="OPERATIONAL RESOURCES"
                title="Resources"
                copy={resourceMeta[resourceTab].description}
              />
              <ResourcesWorkspaceTabs
                resourceTab={resourceTab}
                onSelectTab={setResourceTab}
                clientCount={clients.length}
              />
              {resourceTab === "Client" && (
                <ClientManagementPage
                  clients={clients}
                  projects={projects}
                  user={user}
                  canManage={isCeo || isHoo}
                  embedded
                  onSave={saveClient}
                  onDelete={deleteClient}
                />
              )}
              {resourceTab === "Equipment" && <EquipmentManagementPage projects={projects} embedded />}
              {resourceTab === "Staff" && <StaffManagementPage embedded />}
              {resourceTab === "Services" && (
                <ServicesManagementPage
                  projects={projects}
                  role={role}
                  actorName={user.name}
                  embedded
                  onNotify={notify}
                />
              )}
              {resourceTab !== "Client" &&
                resourceTab !== "Equipment" &&
                resourceTab !== "Staff" &&
                resourceTab !== "Services" && (
                <ModulePage
                  active={`Resources / ${resourceTab}`}
                  user={user}
                  onNotify={notify}
                />
              )}
            </section>
          )}
          {active === "Clients" && !showResources && (
            <ClientManagementPage
              clients={clients}
              projects={projects}
              user={user}
              canManage={isCeo || isHoo}
              onSave={saveClient}
              onDelete={deleteClient}
            />
          )}
          {active === "Equipment" && <EquipmentManagementPage projects={projects} />}
          {active === "Expenses" && (
            <ExpensesPage projects={projects} role={role} onNotify={notify} />
          )}
          {active === "Salaries" && (
            <SalariesPage projects={projects} onNotify={notify} />
          )}
          {(active === "Equipment Rental" || active === "External Supplier Payables") && (
            <EquipmentRentalPage projects={projects} onNotify={notify} />
          )}
          {(active === "Freelancer & Crew Payments" ||
            active === "Freelancer & Crew Payables") && (
            <CrewPaymentsPage projects={projects} onNotify={notify} />
          )}
          {isTechnical && active !== "Dashboard" && active !== "Clients" && (
            <TechnicalEmployeePage
              active={active}
              user={user}
              projects={projects}
              onNotify={notify}
              initialTaskId={focusedTaskId}
              onClearInitialTask={() => setFocusedTaskId(null)}
            />
          )}
          {isProduction &&
            active !== "Dashboard" &&
            active !== "Clients" &&
            active !== "Production" && (
            <ProductionPage
              active={active}
              user={user}
              projects={projects}
              onNotify={notify}
              initialTaskId={focusedTaskId}
              onClearInitialTask={() => setFocusedTaskId(null)}
            />
          )}
          {/* ── Administrator: full admin department ── */}
          {isAdministrator &&
            active !== "Clients" &&
            active !== "My Tasks" &&
            active !== "Reminders" && (
            <AdministrationPage
              active={active}
              user={user}
              onNotify={notify}
              onNavigate={setActive}
            />
          )}
          {isAdministrationEmployee &&
            active !== "Dashboard" &&
            active !== "Employees" &&
            active !== "Clients" &&
            active !== "My Tasks" &&
            active !== "Reminders" && (
            <AdministrationEmployeePage active={active} user={user} onNotify={notify} />
          )}
          {active === "My Tasks" &&
            !isTechnical &&
            !isProduction &&
            !isHoo &&
            !isCeo && (
            <EmployeeTasksWorkspace
              user={user}
              role={role}
              onNotify={notify}
              initialTaskId={focusedTaskId}
              onClearInitialTask={() => setFocusedTaskId(null)}
              eyebrow={`${user.department.toUpperCase()} / MY TASKS`}
            />
          )}
          {isAdministrationEmployee && active === "Employees" && (
            <EmployeesPage projects={projects} isAdministrator />
          )}
          {active === "Notifications" && !isTechnical && !isAdministrationEmployee && (
            <section className="page-section">
              <PageHeader
                eyebrow="EXECUTIVE / NOTIFICATIONS"
                title="Notifications"
                copy="Approval requests and operational updates for the CEO."
              />
              <div className="panel ceo-notification-list">
                {visibleNotifications.map((notification) => (
                  <button
                    key={notification.id}
                    onClick={() => {
                      if (notification.kind === "Invoice") {
                        setProductionView("Invoices");
                        setActive("Production");
                      } else if (notification.kind === "Quotation" && isFinance) {
                        setProductionView("Quotations");
                        setActive("Production");
                      } else {
                        setActive(
                          notification.kind === "Project approval"
                              ? "Project Approvals"
                              : notification.kind === "Quotation"
                                ? "Production"
                                : "Projects",
                        );
                      }
                    }}
                  >
                    <span className="notification-icon">
                      <Bell size={13} />
                    </span>
                    <span>
                      <strong>{notification.title}</strong>
                      <small>{notification.detail}</small>
                      <time>{notification.time}</time>
                    </span>
                    <ArrowUpRight size={14} />
                  </button>
                ))}
              </div>
            </section>
          )}
          {active === "Reminders" && <RemindersPage />}
          {active === "Production" && (
            <section className="page-section production-module">
              <PageHeader
                eyebrow="PRODUCTION"
                title="Production"
                copy="Manage projects and review the production calendar."
              />
              <div className="production-subsections">
                <div className="production-subsection-tabs" role="tablist" aria-label="Production sections">
                  <button
                    role="tab"
                    aria-selected={productionView === "Projects"}
                    className={productionView === "Projects" ? "active" : ""}
                    onClick={() => setProductionView("Projects")}
                  >
                    <ClipboardList size={15} />
                    Projects
                    <span className="nav-count">{projects.length}</span>
                  </button>
                  <button
                    role="tab"
                    aria-selected={productionView === "Project Calendar"}
                    className={
                      productionView === "Project Calendar" ? "active" : ""
                    }
                    onClick={() => setProductionView("Project Calendar")}
                  >
                    <GanttChartSquare size={15} />
                    Project Calendar
                  </button>
                  {(isCeo || isHoo || isFinance) && (
                    <button
                      role="tab"
                      aria-selected={productionView === "Quotations"}
                      className={productionView === "Quotations" ? "active" : ""}
                      onClick={() => setProductionView("Quotations")}
                    >
                      <FileText size={15} />
                      Quotations
                    </button>
                  )}
                  {(isCeo || isHoo || isFinance) && (
                    <button
                      role="tab"
                      aria-selected={productionView === "Invoices"}
                      className={productionView === "Invoices" ? "active" : ""}
                      onClick={() => setProductionView("Invoices")}
                    >
                      <ReceiptText size={15} />
                      Invoices
                    </button>
                  )}
                  <button
                    role="tab"
                    aria-selected={productionView === "Rate Card"}
                    className={productionView === "Rate Card" ? "active" : ""}
                    onClick={() => setProductionView("Rate Card")}
                  >
                    <CircleDollarSign size={15} />
                    Rate Card
                  </button>
                </div>
                {productionView === "Projects" ? (
                  <>
                    {showProjectWorkspace ? (
                      <ProjectCreationView
                        projects={projects}
                        clients={clients}
                        user={user}
                        role={role}
                        project={workspaceEdit?.project}
                        quotation={workspaceEdit?.quotation}
                        existingAllocations={
                          workspaceEdit
                            ? projectAllocations.filter(
                                (a) => a.projectId === workspaceEdit.project.id,
                              )
                            : undefined
                        }
                        resourceCatalog={resourceCatalog}
                        rateCardTemplates={rateCardTemplates}
                        onBack={() => {
                          setWorkspaceEdit(null);
                          setShowProjectWorkspace(false);
                        }}
                        onNotify={notify}
                        onCreateClient={createQuickClientFromWorkspace}
                        onSaveProjectBundle={saveProjectBundle}
                        onDeleteProject={deleteProjectFromWorkspace}
                        onRefreshResources={refreshAllProjectData}
                      />
                    ) : (
                    <>
                    <div className="resource-subview-bar">
                      <div>
                        <h2>Projects</h2>
                        <p>Portfolio overview, approval pipeline, resource allocations, and production schedules.</p>
                      </div>
                      {!(isCeo || isFinance) && (
                        <button
                          type="button"
                          className="button button-primary"
                          onClick={() => {
                            if (isHoo || isProduction || isAdministrator) {
                              setWorkspaceEdit(null);
                              setShowProjectWorkspace(true);
                            } else {
                              setDialog("new");
                            }
                          }}
                        >
                          <Plus size={16} />
                          Create project
                        </button>
                      )}
                    </div>
                    <ProjectsOverviewAnalytics
                      projects={projects}
                      allocations={projectAllocations}
                      quotations={[...createdQuotations, ...quotationSeed]}
                      activeFilter={customFilter}
                      onSelectFilter={setCustomFilter}
                    />
                    <div className="pw-filter-toolbar">
                      <div className="pw-filter-segments" role="tablist" aria-label="Filter projects by approval stage">
                        {[
                          { value: "All", label: "All Projects" },
                          { value: "Under Review", label: "Under Review" },
                          { value: "Approved", label: "Approved" },
                          { value: "Changes Requested", label: "Changes Requested" },
                          { value: "Draft", label: "Draft" },
                          { value: "Rejected", label: "Rejected" },
                        ].map((opt) => {
                          const count =
                            opt.value === "All"
                              ? projects.length
                              : projects.filter(
                                  (p) =>
                                    (p.approvalStatus ??
                                      (p.status === "Rejected" ? "Rejected" : "Approved")) ===
                                    opt.value,
                                ).length;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              role="tab"
                              aria-selected={customFilter === opt.value}
                              className={`pw-filter-tab ${customFilter === opt.value ? "is-active" : ""}`}
                              onClick={() => setCustomFilter(opt.value)}
                            >
                              <span>{opt.label}</span>
                              <span className="pw-filter-count tabular-nums">{count}</span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="pw-filter-search-group">
                        <label className="inline-search pw-directory-search">
                          <Search size={15} />
                          <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search project, ID, client, or manager..."
                          />
                        </label>
                        {(customFilter !== "All" || search.trim() !== "") && (
                          <button
                            type="button"
                            className="button button-secondary pw-clear-filter-btn"
                            onClick={() => {
                              setCustomFilter("All");
                              setSearch("");
                            }}
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="panel pw-directory-panel">
                      <div className="pw-directory-panel-head">
                        <div>
                          <h3>Project Directory</h3>
                          <span className="tabular-nums">
                            Showing {filtered.length} of {projects.length} projects
                            {customFilter !== "All" ? ` · Filtered by ${customFilter}` : ""}
                          </span>
                        </div>
                      </div>
                      {filtered.length ? (
                        <ProjectTable
                          projects={filtered}
                          allocations={projectAllocations}
                          quotations={[...createdQuotations, ...quotationSeed]}
                          onSelect={setSelected}
                          onEdit={
                            !(isCeo || isFinance)
                              ? (proj) => {
                                  const linkedQuote = [...createdQuotations, ...quotationSeed].find(
                                    (q) => q.projectId === proj.id,
                                  );
                                  setWorkspaceEdit({ project: proj, quotation: linkedQuote });
                                  setShowProjectWorkspace(true);
                                }
                              : undefined
                          }
                        />
                      ) : (
                        <div className="empty-state">
                          <Search size={30} />
                          <h3>No matching projects</h3>
                          <p>Try another keyword or clear the current filters.</p>
                        </div>
                      )}
                    </div>
                    </>
                    )}
                  </>
                ) : productionView === "Project Calendar" ? (
                  <ProjectCalendar
                    projects={projects.filter((project) =>
                      ["Upcoming", "In Progress", "Completed"].includes(
                        project.status,
                      ),
                    )}
                    onSelect={setSelected}
                  />
                ) : productionView === "Rate Card" ? (
                  <RateCardPage
                    canManage={isCeo || isHoo}
                    templates={rateCardTemplates}
                    onCreate={saveRateCardTemplate}
                    onUpdate={updateRateCardTemplate}
                    onDelete={deleteRateCardTemplate}
                    onNotify={notify}
                    preparedBy={user.name}
                  />
                ) : productionView === "Invoices" ? (
                  <InvoicePage
                    projects={projects}
                    initialProjectId={invoiceProjectId}
                    canReview={isCeo}
                    canSubmit={isFinance}
                    initialSection="invoices"
                    onSubmitted={notifyInvoiceSubmission}
                    onRevisionRequested={notifyInvoiceRevision}
                  />
                ) : (
                  <QuotationManagement
                    projects={projects}
                    additionalQuotations={createdQuotations}
                    onNotify={notify}
                    onQuotationSubmitted={notifyQuotationSubmission}
                    onEditProject={(quotation, project) => {
                      setWorkspaceEdit({ project, quotation });
                      setProductionView("Projects");
                      setActive("Production");
                      setShowProjectWorkspace(true);
                    }}
                    onOpenProject={(project) => {
                      setWorkspaceEdit({ project });
                      setProductionView("Projects");
                      setActive("Production");
                      setShowProjectWorkspace(true);
                    }}
                    initialProjectId={financeProjectId}
                    reviewChangesLabel={false}
                    reviewOnly={false}
                  />
                )}
              </div>
            </section>
          )}
          {active === "Tasks" && isHoo && (
            <OperationsTasksPage
              projects={projects}
              user={user}
              onNotify={notify}
              initialTaskId={focusedTaskId}
              onClearInitialTask={() => setFocusedTaskId(null)}
            />
          )}
          {(active === "Employees" && !isAdministrationEmployee) && (
            <EmployeesPage projects={projects} isAdministrator={isAdministrator} />
          )}
          {[
            "Assignments",
            "Documents",
            "Reports",
            "Settings",
            "Staff",
          ].includes(active) && (
            <ModulePage active={active} user={user} onNotify={notify} />
          )}
        </div>
      </main>
      {dialog === "new" && !isCeo && !isFinance && !isTechnical && (
        <ProjectDialog
          onClose={() => setDialog(null)}
          onSave={saveProject}
          currentUser={user}
          existingProjectIds={projects.map((project) => project.id)}
          isHoo={isHoo}
          clients={clients}
          onCreateClient={createQuickClient}
        />
      )}
      {selected && (
        <ProjectDetailModal
          selected={selected}
          allocations={projectAllocations}
          documents={projectDocuments}
          activityLogs={projectActivityLogs}
          isCeo={isCeo}
          isHoo={isHoo}
          approval={approvals[selected.id]}
          onClose={() => setSelected(null)}
          isFinance={isFinance}
          invoice={invoiceSeed.find((invoice) => invoice.projectId === selected.id)}
          quotation={[...createdQuotations, ...quotationSeed].find(
            (quotation) => quotation.projectId === selected.id,
          )}
          onEditProject={
            !(isCeo || isFinance)
              ? (proj) => {
                  const linkedQuote = [...createdQuotations, ...quotationSeed].find(
                    (q) => q.projectId === proj.id,
                  );
                  setSelected(null);
                  setWorkspaceEdit({ project: proj, quotation: linkedQuote });
                  setProductionView("Projects");
                  setActive("Production");
                  setShowProjectWorkspace(true);
                }
              : undefined
          }
          onQuotationAction={() => {
            setSelected(null);
            setFinanceProjectId(selected.id);
            setProductionView("Quotations");
            setActive("Production");
          }}
          onInvoiceAction={() => {
            setSelected(null);
            setInvoiceProjectId(selected.id);
            setProductionView("Invoices");
            setActive("Production");
          }}
          onResubmit={
            isHoo && selected.approvalStatus === "Changes Requested"
              ? () => {
                  void updateApproval(selected, "Pending approval", "");
                }
              : undefined
          }
          onApprovalSubmit={updateApproval}
          onUpdateExecution={updateProjectExecution}
          onAddDocument={addProjectDocumentHandler}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
      </div>
  );
}
