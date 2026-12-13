"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clapperboard,
  Clock,
  Download,
  Edit3,
  Eye,
  FolderKanban,
  Layers,
  Plus,
  Radio,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { PageHeader } from "../common/PageHeader";
import { Project, Role } from "../../lib/types";
import {
  ChinarService,
  ServiceAllocation,
  ServiceAllocationStatus,
  ServiceAvailabilityStatus,
  ServiceUnitType,
  ServicesWorkspaceState,
} from "../../lib/services-types";
import { buildInitialServicesWorkspaceState } from "../../lib/services-seed";
import {
  deriveNextSequentialCode,
  escapeCsvCell,
  formatCurrency,
} from "../../lib/equipment-logic";
import { safeParseJson } from "../../lib/safe-json";

const SERVICES_STORAGE_KEY = "cmcs-services-workspace-v1";

const UNIT_TYPES: ServiceUnitType[] = [
  "Per Hour",
  "Per Day",
  "Per Project",
  "Per Minute",
  "Per Package",
  "Custom",
];

const AVAILABILITY_STATUSES: ServiceAvailabilityStatus[] = [
  "Available",
  "Busy",
  "Inactive",
];

const ALLOCATION_STATUSES: ServiceAllocationStatus[] = [
  "Scheduled",
  "In Progress",
  "Delivered",
  "Cancelled",
];

const SERVICE_LINE_SUGGESTIONS = [
  "Video Editing",
  "Satellite & Transmission",
  "Post-Production",
  "Live Broadcast",
  "Audio & Studio",
  "Motion Graphics",
  "Studio Production",
  "Localization & Subtitling",
];

function serviceStatusClass(status: ServiceAvailabilityStatus) {
  if (status === "Available") return "is-available";
  if (status === "Busy") return "is-maintenance";
  return "is-lost";
}

function allocationStatusClass(status: ServiceAllocationStatus) {
  if (status === "Delivered") return "is-available";
  if (status === "In Progress") return "is-booked";
  if (status === "Scheduled") return "is-maintenance";
  return "is-lost";
}

function makeServiceUid(prefix: string) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
}

function ServiceIconForLine({ serviceLine }: { serviceLine: string }) {
  const lower = serviceLine.toLowerCase();
  if (lower.includes("satellite") || lower.includes("transmission") || lower.includes("liveu")) {
    return <Radio size={15} />;
  }
  return <Clapperboard size={15} />;
}

function ServiceFormModal({
  service,
  onClose,
  onSave,
}: {
  service?: ChinarService;
  onClose: () => void;
  onSave: (
    payload: Omit<ChinarService, "id" | "code" | "createdAt" | "updatedAt"> & {
      id?: string;
      code?: string;
    },
  ) => { ok: true } | { ok: false; error: string };
}) {
  const [name, setName] = useState(service?.name ?? "");
  const [serviceLine, setServiceLine] = useState(service?.serviceLine ?? "");
  const [unitType, setUnitType] = useState<ServiceUnitType>(
    service?.unitType ?? "Per Day",
  );
  const [standardRate, setStandardRate] = useState(
    String(service?.standardRate ?? 0),
  );
  const [currency, setCurrency] = useState<"USD" | "AFN">(
    service?.currency ?? "USD",
  );
  const [status, setStatus] = useState<ServiceAvailabilityStatus>(
    service?.status ?? "Available",
  );
  const [leadTime, setLeadTime] = useState(service?.leadTime ?? "");
  const [deliverables, setDeliverables] = useState(service?.deliverables ?? "");
  const [description, setDescription] = useState(service?.description ?? "");
  const [notes, setNotes] = useState(service?.notes ?? "");
  const [image, setImage] = useState(service?.image ?? "");
  const [error, setError] = useState("");

  function handleImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Image size must be 5 MB or smaller.");
      return;
    }
    setError("");
    const reader = new FileReader();
    reader.onload = () => setImage(typeof reader.result === "string" ? reader.result : "");
    reader.readAsDataURL(file);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const res = onSave({
      id: service?.id,
      code: service?.code,
      name: name.trim(),
      serviceLine: serviceLine.trim(),
      unitType,
      standardRate: Math.max(0, Number(standardRate) || 0),
      currency,
      leadTime: leadTime.trim(),
      deliverables: deliverables.trim(),
      description: description.trim(),
      image: image || undefined,
      status,
      notes: notes.trim(),
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onClose();
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog eqp-modal-wide" role="dialog" aria-modal="true">
        <div className="dialog-head">
          <div>
            <span className="eyebrow">
              {service ? service.code : "NEW CHINAR SERVICE"}
            </span>
            <h2>{service ? `Edit ${service.name}` : "Add Chinar Service"}</h2>
            <p>
              Register a production, post-production, satellite, or broadcast service offered
              by Chinar.
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form className="dialog-form" onSubmit={handleSubmit}>
          <div className="eqp-form-grid">
            <label>
              <span>Service Name *</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Video Editing, Ku-Band Satellite Uplink"
              />
            </label>
            <label>
              <span>Service Group / Line</span>
              <input
                list="chinar-service-lines"
                value={serviceLine}
                onChange={(e) => setServiceLine(e.target.value)}
                placeholder="e.g. Video Editing, Satellite & Transmission"
              />
              <datalist id="chinar-service-lines">
                {SERVICE_LINE_SUGGESTIONS.map((opt) => (
                  <option key={opt} value={opt} />
                ))}
              </datalist>
            </label>
            <label>
              <span>Billing Unit</span>
              <select
                value={unitType}
                onChange={(e) => setUnitType(e.target.value as ServiceUnitType)}
              >
                {UNIT_TYPES.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Standard Rate *</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={standardRate}
                onChange={(e) => setStandardRate(e.target.value)}
              />
            </label>
            <label>
              <span>Currency</span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as "USD" | "AFN")}
              >
                <option value="USD">USD</option>
                <option value="AFN">AFN</option>
              </select>
            </label>
            <label>
              <span>Availability Status</span>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as ServiceAvailabilityStatus)
                }
              >
                {AVAILABILITY_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Turnaround / Lead Time</span>
              <input
                value={leadTime}
                onChange={(e) => setLeadTime(e.target.value)}
                placeholder="e.g. Same day, 4 hours advance, 48 hours"
              />
            </label>
            <label>
              <span>Included Deliverables</span>
              <input
                value={deliverables}
                onChange={(e) => setDeliverables(e.target.value)}
                placeholder="e.g. ProRes master, color pass, MCR uplink slot"
              />
            </label>
          </div>

          <label>
            <span>Service Description</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Technical workflow, studio specs, crew support, or capacity..."
            />
          </label>

          <label>
            <span>Operational Notes</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Booking requirements, prerequisites, or internal instructions..."
            />
          </label>

          <div className="eqp-upload-row">
            <label className="upload-field">
              <span>Service Image / Thumbnail</span>
              <div>
                <Upload size={14} /> Upload Image
                <input type="file" accept="image/*" hidden onChange={handleImage} />
              </div>
            </label>
            {image && (
              <div className="eqp-img-preview">
                <img src={image} alt={name || "Service preview"} />
                <button type="button" onClick={() => setImage("")}>
                  Remove
                </button>
              </div>
            )}
          </div>

          {error && <p className="field-error">{error}</p>}

          <div className="dialog-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-button">
              {service ? "Save Changes" : "Register Service"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ServiceDetailModal({
  service,
  allocations,
  canManage,
  onClose,
  onEdit,
  onAllocate,
}: {
  service: ChinarService;
  allocations: ServiceAllocation[];
  canManage: boolean;
  onClose: () => void;
  onEdit: (service: ChinarService) => void;
  onAllocate: (service: ChinarService) => void;
}) {
  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog eqp-modal-wide" role="dialog" aria-modal="true">
        <div className="dialog-head">
          <div>
            <span className="eyebrow">
              {service.code}
              {service.serviceLine ? ` · ${service.serviceLine}` : ""}
            </span>
            <h2>{service.name}</h2>
            <p>{service.leadTime ? `Lead time: ${service.leadTime}` : "Chinar Service"}</p>
          </div>
          <div className="eqp-modal-head-actions">
            {canManage && (
              <>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => onEdit(service)}
                >
                  <Edit3 size={14} /> Edit
                </button>
                <button
                  type="button"
                  className="primary-button eqp-compact-btn"
                  onClick={() => onAllocate(service)}
                >
                  <Plus size={14} /> Allocate to Project
                </button>
              </>
            )}
            <button
              type="button"
              className="icon-button"
              onClick={onClose}
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="eqp-detail-body">
          <div className="eqp-detail-metrics">
            <div>
              <small>Status</small>
              <span className={`eqp-status-badge ${serviceStatusClass(service.status)}`}>
                {service.status}
              </span>
            </div>
            <div>
              <small>Standard Rate</small>
              <strong>
                {formatCurrency(service.standardRate, service.currency)} · {service.unitType}
              </strong>
            </div>
            <div>
              <small>Lead Time</small>
              <strong>{service.leadTime || "Standard"}</strong>
            </div>
            <div>
              <small>Project Allocations</small>
              <strong>{allocations.length}</strong>
            </div>
          </div>

          {service.image && (
            <div className="eqp-subpanel">
              <img
                src={service.image}
                alt={service.name}
                style={{
                  maxHeight: 180,
                  width: "100%",
                  objectFit: "cover",
                  borderRadius: 8,
                }}
              />
            </div>
          )}

          {service.deliverables && (
            <div className="eqp-note-box">
              <strong>Included Deliverables:</strong> {service.deliverables}
            </div>
          )}

          {service.description && (
            <div className="eqp-note-box">
              <strong>Scope & Specifications:</strong> {service.description}
            </div>
          )}

          {service.notes && (
            <div className="eqp-note-box">
              <strong>Operational Notes:</strong> {service.notes}
            </div>
          )}

          <div className="eqp-subpanel">
            <div className="eqp-subpanel-head">
              <CalendarClock size={15} />
              <strong>Project Service Schedule ({allocations.length})</strong>
            </div>
            {allocations.length === 0 ? (
              <p className="eqp-muted-text">
                No project allocations recorded for this service yet.
              </p>
            ) : (
              allocations.map((alloc) => (
                <div className="eqp-mini-row" key={alloc.id}>
                  <div>
                    <strong>
                      {alloc.code} · {alloc.projectName}
                    </strong>
                    <small>
                      {alloc.startDate} → {alloc.endDate} · {alloc.quantity} ×{" "}
                      {formatCurrency(alloc.unitRate, alloc.currency)} ={" "}
                      {formatCurrency(alloc.totalAmount, alloc.currency)}
                    </small>
                  </div>
                  <span className={`eqp-status-badge ${allocationStatusClass(alloc.status)}`}>
                    {alloc.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ServiceAllocationModal({
  services,
  projects,
  initialService,
  onClose,
  onSave,
}: {
  services: ChinarService[];
  projects: Project[];
  initialService?: ChinarService;
  onClose: () => void;
  onSave: (input: {
    serviceId: string;
    projectId: string;
    projectName: string;
    quantity: number;
    unitRate: number;
    startDate: string;
    endDate: string;
    assignedLead: string;
    status: ServiceAllocationStatus;
    notes: string;
  }) => { ok: true } | { ok: false; error: string };
}) {
  const defaultService = initialService ?? services[0];
  const [serviceId, setServiceId] = useState(defaultService?.id ?? "");
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [quantity, setQuantity] = useState("1");
  const [unitRate, setUnitRate] = useState(
    String(defaultService?.standardRate ?? 0),
  );
  const today = new Date().toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [assignedLead, setAssignedLead] = useState("");
  const [status, setStatus] = useState<ServiceAllocationStatus>("Scheduled");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const selectedService = services.find((s) => s.id === serviceId);
  const parsedQty = Math.max(0.5, Number(quantity) || 1);
  const parsedRate = Math.max(0, Number(unitRate) || 0);
  const totalAmount = Math.round(parsedQty * parsedRate * 100) / 100;

  function handleServiceChange(nextId: string) {
    setServiceId(nextId);
    const found = services.find((s) => s.id === nextId);
    if (found) {
      setUnitRate(String(found.standardRate));
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const project = projects.find((p) => p.id === projectId);
    if (!project) {
      setError("Please select a CMCS project.");
      return;
    }
    const res = onSave({
      serviceId,
      projectId: project.id,
      projectName: project.name,
      quantity: parsedQty,
      unitRate: parsedRate,
      startDate,
      endDate,
      assignedLead: assignedLead.trim(),
      status,
      notes: notes.trim(),
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onClose();
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog eqp-modal-wide" role="dialog" aria-modal="true">
        <div className="dialog-head">
          <div>
            <span className="eyebrow">SERVICE PROJECT ALLOCATION</span>
            <h2>Allocate Chinar Service to Project</h2>
            <p>Assign editing, satellite, audio, or live broadcast services to a project.</p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form className="dialog-form" onSubmit={submit}>
          <div className="eqp-form-grid">
            <label>
              <span>Chinar Service *</span>
              <select
                value={serviceId}
                onChange={(e) => handleServiceChange(e.target.value)}
              >
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name} ({formatCurrency(s.standardRate, s.currency)}/
                    {s.unitType})
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>CMCS Project *</span>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id} · {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>
                Quantity ({selectedService?.unitType ?? "Units"}) *
              </span>
              <input
                type="number"
                min={0.5}
                step="0.5"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>
            <label>
              <span>
                Agreed Rate ({selectedService?.currency ?? "USD"})
              </span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={unitRate}
                onChange={(e) => setUnitRate(e.target.value)}
              />
            </label>
            <label>
              <span>Start Date</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </label>
            <label>
              <span>End Date</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </label>
            <label>
              <span>Assigned Lead / Engineer</span>
              <input
                value={assignedLead}
                onChange={(e) => setAssignedLead(e.target.value)}
                placeholder="e.g. Senior Editor / DSNG Engineer"
              />
            </label>
            <label>
              <span>Delivery Status</span>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as ServiceAllocationStatus)
                }
              >
                {ALLOCATION_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="eqp-calc-summary">
            <div>
              <small>Unit Pricing</small>
              <strong>
                {formatCurrency(parsedRate, selectedService?.currency ?? "USD")} ×{" "}
                {parsedQty} ({selectedService?.unitType ?? "Units"})
              </strong>
            </div>
            <div>
              <small>Total Service Value</small>
              <strong>
                {formatCurrency(totalAmount, selectedService?.currency ?? "USD")}
              </strong>
            </div>
          </div>

          <label>
            <span>Allocation Notes</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Satellite coordinates, edit suite requirements, delivery format..."
            />
          </label>

          {error && <p className="field-error">{error}</p>}

          <div className="dialog-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-button">
              Confirm Allocation
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ServicesManagementPage({
  projects = [],
  role,
  actorName,
  embedded = false,
  onNotify,
}: {
  projects?: Project[];
  role: Role;
  actorName: string;
  embedded?: boolean;
  onNotify?: (message: string) => void;
}) {
  const canManage =
    role === "hoo" || role === "ceo" || role === "admin" || role === "production";

  const [state, setState] = useState<ServicesWorkspaceState>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = window.localStorage.getItem(SERVICES_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as ServicesWorkspaceState;
          if (parsed && Array.isArray(parsed.services)) {
            return parsed;
          }
        }
      } catch {
        // Fallback to seed
      }
    }
    return buildInitialServicesWorkspaceState();
  });

  useEffect(() => {
    let active = true;
    fetch("/api/services")
      .then((res) => (res.ok ? safeParseJson<{ success?: boolean; source?: string; data?: ServicesWorkspaceState }>(res) : null))
      .then((payload) => {
        if (
          !active ||
          !payload?.success ||
          payload.source !== "postgres" ||
          !payload.data
        ) {
          return;
        }
        setState(payload.data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  function commitState(
    updater: (prev: ServicesWorkspaceState) => ServicesWorkspaceState,
    toastMessage?: string,
  ) {
    setState((prev) => {
      const next: ServicesWorkspaceState = {
        ...updater(prev),
        updatedAt: new Date().toISOString(),
      };
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(SERVICES_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
      }
      fetch("/api/services", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-cmcs-role": role,
          "x-cmcs-actor": actorName,
        },
        body: JSON.stringify({ action: "sync_state", state: next }),
      }).catch(() => {});
      return next;
    });
    if (toastMessage && onNotify) onNotify(toastMessage);
  }

  const [activeTab, setActiveTab] = useState<"catalog" | "allocations">("catalog");
  const [search, setSearch] = useState("");
  const [lineFilter, setLineFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [serviceModal, setServiceModal] = useState<ChinarService | "new" | null>(
    null,
  );
  const [detailServiceId, setDetailServiceId] = useState<string | null>(null);
  const [allocModalService, setAllocModalService] = useState<
    ChinarService | "choose" | null
  >(null);
  const [confirmDeleteServiceId, setConfirmDeleteServiceId] = useState<
    string | null
  >(null);
  const [confirmDeleteAllocId, setConfirmDeleteAllocId] = useState<
    string | null
  >(null);
  const [actionError, setActionError] = useState("");

  const serviceLines = useMemo(() => {
    const set = new Set<string>();
    for (const s of state.services) {
      if (s.serviceLine.trim()) set.add(s.serviceLine.trim());
    }
    return Array.from(set).sort();
  }, [state.services]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.services.filter((s) => {
      const matchSearch =
        !q ||
        s.code.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.serviceLine.toLowerCase().includes(q) ||
        s.deliverables.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q);
      const matchLine = lineFilter === "All" || s.serviceLine === lineFilter;
      const matchStatus = statusFilter === "All" || s.status === statusFilter;
      return matchSearch && matchLine && matchStatus;
    });
  }, [lineFilter, search, state.services, statusFilter]);

  const filteredAllocations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.allocations.filter((a) => {
      const matchSearch =
        !q ||
        a.code.toLowerCase().includes(q) ||
        a.serviceName.toLowerCase().includes(q) ||
        a.projectName.toLowerCase().includes(q) ||
        a.assignedLead.toLowerCase().includes(q);
      const matchStatus = statusFilter === "All" || a.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [search, state.allocations, statusFilter]);

  const detailService = state.services.find((s) => s.id === detailServiceId);

  const availableCount = state.services.filter(
    (s) => s.status === "Available",
  ).length;
  const activeAllocationsCount = state.allocations.filter(
    (a) => a.status === "Scheduled" || a.status === "In Progress",
  ).length;
  const totalAllocatedUsd = state.allocations
    .filter((a) => a.status !== "Cancelled" && a.currency === "USD")
    .reduce((sum, a) => sum + a.totalAmount, 0);

  function saveService(
    input: Omit<ChinarService, "id" | "code" | "createdAt" | "updatedAt"> & {
      id?: string;
      code?: string;
    },
  ): { ok: true } | { ok: false; error: string } {
    if (!input.name.trim()) {
      return { ok: false, error: "Service name is required." };
    }
    const existing = input.id
      ? state.services.find((s) => s.id === input.id)
      : undefined;
    const today = new Date().toISOString().slice(0, 10);
    const code =
      input.code?.trim() ||
      existing?.code ||
      deriveNextSequentialCode(
        "SRV-",
        state.services.map((s) => s.code),
      );
    const saved: ChinarService = {
      ...input,
      id: existing?.id ?? makeServiceUid("SRV"),
      code,
      createdAt: existing?.createdAt ?? today,
      updatedAt: today,
    };

    commitState(
      (prev) => ({
        ...prev,
        services: existing
          ? prev.services.map((s) => (s.id === existing.id ? saved : s))
          : [saved, ...prev.services],
        allocations: existing
          ? prev.allocations.map((a) =>
              a.serviceId === existing.id ? { ...a, serviceName: saved.name } : a,
            )
          : prev.allocations,
      }),
      `Service "${saved.name}" ${existing ? "updated" : "registered"}.`,
    );
    return { ok: true };
  }

  function deleteService(id: string) {
    const target = state.services.find((s) => s.id === id);
    if (!target) return;
    const hasActiveAlloc = state.allocations.some(
      (a) =>
        a.serviceId === id &&
        (a.status === "Scheduled" || a.status === "In Progress"),
    );
    if (hasActiveAlloc) {
      setActionError(
        `Cannot remove "${target.name}" while scheduled or in-progress project allocations exist.`,
      );
      setConfirmDeleteServiceId(null);
      return;
    }
    setActionError("");
    commitState(
      (prev) => ({
        ...prev,
        services: prev.services.filter((s) => s.id !== id),
      }),
      `Service "${target.name}" removed.`,
    );
    setConfirmDeleteServiceId(null);
    if (detailServiceId === id) setDetailServiceId(null);
  }

  function createAllocation(input: {
    serviceId: string;
    projectId: string;
    projectName: string;
    quantity: number;
    unitRate: number;
    startDate: string;
    endDate: string;
    assignedLead: string;
    status: ServiceAllocationStatus;
    notes: string;
  }): { ok: true } | { ok: false; error: string } {
    const srv = state.services.find((s) => s.id === input.serviceId);
    if (!srv) return { ok: false, error: "Selected service not found." };
    if (input.endDate < input.startDate) {
      return { ok: false, error: "End date cannot be earlier than start date." };
    }
    const totalAmount = Math.round(input.quantity * input.unitRate * 100) / 100;
    const allocation: ServiceAllocation = {
      id: makeServiceUid("SRA"),
      code: deriveNextSequentialCode(
        "SRA-",
        state.allocations.map((a) => a.code),
      ),
      serviceId: srv.id,
      serviceName: srv.name,
      projectId: input.projectId,
      projectName: input.projectName,
      quantity: input.quantity,
      unitType: srv.unitType,
      unitRate: input.unitRate,
      currency: srv.currency,
      totalAmount,
      startDate: input.startDate,
      endDate: input.endDate,
      assignedLead: input.assignedLead,
      status: input.status,
      notes: input.notes,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    commitState(
      (prev) => ({
        ...prev,
        allocations: [allocation, ...prev.allocations],
      }),
      `Allocated "${srv.name}" to ${input.projectName}.`,
    );
    return { ok: true };
  }

  function updateAllocationStatus(id: string, nextStatus: ServiceAllocationStatus) {
    commitState(
      (prev) => ({
        ...prev,
        allocations: prev.allocations.map((a) =>
          a.id === id ? { ...a, status: nextStatus } : a,
        ),
      }),
      `Service allocation updated to ${nextStatus}.`,
    );
  }

  function deleteAllocation(id: string) {
    const target = state.allocations.find((a) => a.id === id);
    if (!target) return;
    commitState(
      (prev) => ({
        ...prev,
        allocations: prev.allocations.filter((a) => a.id !== id),
      }),
      `Allocation ${target.code} removed.`,
    );
    setConfirmDeleteAllocId(null);
  }

  function exportCsv() {
    if (activeTab === "catalog") {
      const headers = [
        "Code",
        "Service Name",
        "Service Line",
        "Billing Unit",
        "Rate",
        "Currency",
        "Lead Time",
        "Status",
        "Deliverables",
      ];
      const rows = filteredServices.map((s) => [
        s.code,
        s.name,
        s.serviceLine,
        s.unitType,
        s.standardRate,
        s.currency,
        s.leadTime,
        s.status,
        s.deliverables,
      ]);
      const csv = [headers, ...rows]
        .map((r) => r.map((c) => escapeCsvCell(c)).join(","))
        .join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `chinar-services-catalog-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const headers = [
      "Code",
      "Service",
      "Project",
      "Start Date",
      "End Date",
      "Qty",
      "Unit",
      "Rate",
      "Total",
      "Lead",
      "Status",
    ];
    const rows = filteredAllocations.map((a) => [
      a.code,
      a.serviceName,
      a.projectName,
      a.startDate,
      a.endDate,
      a.quantity,
      a.unitType,
      a.unitRate,
      a.totalAmount,
      a.assignedLead,
      a.status,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => escapeCsvCell(c)).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chinar-service-allocations-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="page-section equipment-page eqp-workspace">
      {embedded ? (
        <div className="resource-subview-bar">
          <div>
            <h2>Chinar Services</h2>
            <p>Manage video editing, satellite uplinks, live broadcast switching, audio mastering, and media services delivered by Chinar.</p>
          </div>
          <div className="res-subview-meta">
            <span className="eqp-role-meta">
              {state.services.length} Services · {serviceLines.length} Service Lines ·{" "}
              {activeAllocationsCount} Active Allocations
            </span>
          </div>
        </div>
      ) : (
        <>
          <PageHeader
            eyebrow="RESOURCES / CHINAR SERVICES"
            title="Chinar Services"
            copy="Manage video editing, satellite uplinks, live broadcast switching, audio mastering, and media services delivered by Chinar."
          />
          <div className="eqp-role-strip">
            <span>
              {canManage
                ? "Manage Chinar's service catalog, standard billing rates, turnaround times, and project allocations."
                : "Read-only catalog of Chinar media & transmission services."}
            </span>
            <div className="eqp-actions">
              <span className="eqp-role-meta">
                {state.services.length} Services · {serviceLines.length} Service Lines ·{" "}
                {activeAllocationsCount} Active Allocations
              </span>
            </div>
          </div>
        </>
      )}

      <div className="eqp-kpi-grid">
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Total Services</span>
            <span className="eqp-kpi-icon eqp-icon-blue">
              <Layers size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{state.services.length}</div>
          <div className="eqp-kpi-sub">
            {serviceLines.length} service line{serviceLines.length === 1 ? "" : "s"} · CMCS catalog
          </div>
        </div>
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Available Services</span>
            <span className="eqp-kpi-icon eqp-icon-green">
              <CheckCircle2 size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{availableCount}</div>
          <div className="eqp-kpi-sub">
            {state.services.filter((s) => s.status === "Busy").length} busy ·{" "}
            {state.services.filter((s) => s.status === "Inactive").length} paused
          </div>
        </div>
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Active Bookings</span>
            <span className="eqp-kpi-icon eqp-icon-blue">
              <CalendarClock size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{activeAllocationsCount}</div>
          <div className="eqp-kpi-sub">
            {state.allocations.filter((a) => a.status === "Delivered").length} delivered ·{" "}
            {state.allocations.length} total allocations
          </div>
        </div>
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Allocated Service Value</span>
            <span className="eqp-kpi-icon eqp-icon-amber">
              <Radio size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{formatCurrency(totalAllocatedUsd)}</div>
          <div className="eqp-kpi-sub">Across active & delivered project jobs</div>
        </div>
      </div>

      <div className="eqp-subnav" role="tablist" aria-label="Services views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "catalog"}
          className={`eqp-subnav-tab ${activeTab === "catalog" ? "selected" : ""}`}
          onClick={() => {
            setActiveTab("catalog");
            setStatusFilter("All");
          }}
        >
          <Clapperboard size={15} />
          <span>Service Catalog</span>
          <span className="eqp-tab-count">{state.services.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "allocations"}
          className={`eqp-subnav-tab ${activeTab === "allocations" ? "selected" : ""}`}
          onClick={() => {
            setActiveTab("allocations");
            setStatusFilter("All");
          }}
        >
          <FolderKanban size={15} />
          <span>Project Service Allocations</span>
          <span className="eqp-tab-count">{state.allocations.length}</span>
        </button>
      </div>

      <div className="eqp-toolbar panel">
        <div className="eqp-search-box">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              activeTab === "catalog"
                ? "Search services, video editing, satellite, deliverables..."
                : "Search allocations, service, project, assigned lead..."
            }
          />
        </div>
        <div className="eqp-toolbar-controls">
          {activeTab === "catalog" && (
            <select
              value={lineFilter}
              onChange={(e) => setLineFilter(e.target.value)}
              aria-label="Filter by service line"
            >
              <option value="All">All service lines</option>
              {serviceLines.map((line) => (
                <option key={line} value={line}>
                  {line}
                </option>
              ))}
            </select>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="All">All statuses</option>
            {(activeTab === "catalog"
              ? AVAILABILITY_STATUSES
              : ALLOCATION_STATUSES
            ).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button type="button" className="secondary-button" onClick={exportCsv}>
            <Download size={14} /> Export
          </button>
          {canManage &&
            (activeTab === "catalog" ? (
              <button
                type="button"
                className="primary-button"
                onClick={() => setServiceModal("new")}
              >
                <Plus size={14} /> Add Service
              </button>
            ) : (
              <button
                type="button"
                className="primary-button"
                onClick={() => setAllocModalService("choose")}
              >
                <Plus size={14} /> Allocate Service
              </button>
            ))}
        </div>
      </div>

      {actionError && (
        <div className="eqp-alert-banner is-error">
          <AlertTriangle size={16} />
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError("")}
            aria-label="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {activeTab === "catalog" ? (
        <div className="panel eqp-table-panel">
          <div className="eqp-panel-header">
            <div>
              <h3>Chinar Service Catalog ({filteredServices.length})</h3>
              <p>
                Post-production, satellite transmission, live switching, audio mastering, and
                custom services
              </p>
            </div>
          </div>

          <div className="table-wrap eqp-desktop-table">
            <table className="data-table eqp-data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Service</th>
                  <th>Service Line</th>
                  <th>Standard Rate</th>
                  <th>Turnaround</th>
                  <th>Deliverables</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredServices.map((srv) => (
                  <tr key={srv.id}>
                    <td className="eqp-code-mono">{srv.code}</td>
                    <td>
                      <div className="eqp-asset-cell">
                        <span className="eqp-thumb">
                          {srv.image ? (
                            <img src={srv.image} alt={srv.name} />
                          ) : (
                            <ServiceIconForLine serviceLine={srv.serviceLine} />
                          )}
                        </span>
                        <div>
                          <button
                            type="button"
                            className="eqp-row-link"
                            onClick={() => setDetailServiceId(srv.id)}
                          >
                            {srv.name}
                          </button>
                          <small>{srv.description || "Chinar production service"}</small>
                        </div>
                      </div>
                    </td>
                    <td>{srv.serviceLine || "General"}</td>
                    <td>
                      <div className="eqp-cell-stack">
                        <strong>
                          {formatCurrency(srv.standardRate, srv.currency)}
                        </strong>
                        <small>{srv.unitType}</small>
                      </div>
                    </td>
                    <td>
                      <span className="eqp-cell-stack">
                        <small>{srv.leadTime || "Standard"}</small>
                      </span>
                    </td>
                    <td>{srv.deliverables || "—"}</td>
                    <td>
                      <span
                        className={`eqp-status-badge ${serviceStatusClass(srv.status)}`}
                      >
                        {srv.status === "Available" ? (
                          <CheckCircle2 size={12} />
                        ) : srv.status === "Busy" ? (
                          <Clock size={12} />
                        ) : (
                          <XCircle size={12} />
                        )}{" "}
                        {srv.status}
                      </span>
                    </td>
                    <td>
                      {confirmDeleteServiceId === srv.id ? (
                        <div className="eqp-confirm-inline">
                          <button
                            type="button"
                            className="eqp-danger-btn"
                            onClick={() => deleteService(srv.id)}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            className="eqp-cancel-mini"
                            onClick={() => setConfirmDeleteServiceId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="eqp-actions">
                          {canManage && (
                            <button
                              type="button"
                              className="secondary-button eqp-compact-btn"
                              onClick={() => setAllocModalService(srv)}
                            >
                              Allocate
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => setDetailServiceId(srv.id)}
                            title="Inspect service"
                          >
                            <Eye size={14} />
                          </button>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                className="icon-button"
                                onClick={() => setServiceModal(srv)}
                                title="Edit service"
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                type="button"
                                className="icon-button danger-text"
                                onClick={() => setConfirmDeleteServiceId(srv.id)}
                                title="Delete service"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="eqp-mobile-cards">
            {filteredServices.map((srv) => (
              <div className="eqp-mobile-card" key={srv.id}>
                <div className="eqp-mobile-card-top">
                  <span className="eqp-code-mono">{srv.code}</span>
                  <span
                    className={`eqp-status-badge ${serviceStatusClass(srv.status)}`}
                  >
                    {srv.status}
                  </span>
                </div>
                <strong>{srv.name}</strong>
                <p>
                  {srv.serviceLine || "General"} ·{" "}
                  {formatCurrency(srv.standardRate, srv.currency)} ({srv.unitType})
                </p>
                <div className="eqp-mobile-actions">
                  <button
                    type="button"
                    className="secondary-button eqp-compact-btn"
                    onClick={() => setDetailServiceId(srv.id)}
                  >
                    Inspect
                  </button>
                  {canManage && (
                    <>
                      <button
                        type="button"
                        className="secondary-button eqp-compact-btn"
                        onClick={() => setServiceModal(srv)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="primary-button eqp-compact-btn"
                        onClick={() => setAllocModalService(srv)}
                      >
                        Allocate
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          {filteredServices.length === 0 && (
            <div className="eqp-empty-mini">
              No matching Chinar services found. Try clearing filters or add a new
              service.
            </div>
          )}
        </div>
      ) : (
        <div className="panel eqp-table-panel">
          <div className="eqp-panel-header">
            <div>
              <h3>Project Service Allocations ({filteredAllocations.length})</h3>
              <p>Track Chinar editing, satellite, and production services assigned to projects</p>
            </div>
          </div>

          <div className="table-wrap eqp-desktop-table">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Service</th>
                  <th>CMCS Project</th>
                  <th>Schedule</th>
                  <th>Qty × Rate</th>
                  <th>Total Value</th>
                  <th>Assigned Lead</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredAllocations.map((alloc) => (
                  <tr key={alloc.id}>
                    <td className="eqp-code-mono">{alloc.code}</td>
                    <td>
                      <strong>{alloc.serviceName}</strong>
                    </td>
                    <td>{alloc.projectName}</td>
                    <td>
                      {alloc.startDate} → {alloc.endDate}
                    </td>
                    <td>
                      {alloc.quantity} ({alloc.unitType}) ×{" "}
                      {formatCurrency(alloc.unitRate, alloc.currency)}
                    </td>
                    <td>
                      <strong>{formatCurrency(alloc.totalAmount, alloc.currency)}</strong>
                    </td>
                    <td>{alloc.assignedLead || "—"}</td>
                    <td>
                      {canManage ? (
                        <select
                          className="eqp-inline-select"
                          value={alloc.status}
                          onChange={(e) =>
                            updateAllocationStatus(
                              alloc.id,
                              e.target.value as ServiceAllocationStatus,
                            )
                          }
                        >
                          {ALLOCATION_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          className={`eqp-status-badge ${allocationStatusClass(
                            alloc.status,
                          )}`}
                        >
                          {alloc.status}
                        </span>
                      )}
                    </td>
                    <td>
                      {confirmDeleteAllocId === alloc.id ? (
                        <div className="eqp-confirm-inline">
                          <button
                            type="button"
                            className="eqp-danger-btn"
                            onClick={() => deleteAllocation(alloc.id)}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            className="eqp-cancel-mini"
                            onClick={() => setConfirmDeleteAllocId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        canManage && (
                          <button
                            type="button"
                            className="icon-button danger-text"
                            onClick={() => setConfirmDeleteAllocId(alloc.id)}
                            title="Remove allocation"
                          >
                            <Trash2 size={14} />
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="eqp-mobile-cards">
            {filteredAllocations.map((alloc) => (
              <div className="eqp-mobile-card" key={alloc.id}>
                <div className="eqp-mobile-card-top">
                  <span className="eqp-code-mono">{alloc.code}</span>
                  <span
                    className={`eqp-status-badge ${allocationStatusClass(alloc.status)}`}
                  >
                    {alloc.status}
                  </span>
                </div>
                <strong>{alloc.serviceName}</strong>
                <p>
                  {alloc.projectName} · {alloc.startDate} → {alloc.endDate} ·{" "}
                  {formatCurrency(alloc.totalAmount, alloc.currency)}
                </p>
              </div>
            ))}
          </div>

          {filteredAllocations.length === 0 && (
            <div className="eqp-empty-mini">
              No project service allocations found.
            </div>
          )}
        </div>
      )}

      {serviceModal && (
        <ServiceFormModal
          service={serviceModal === "new" ? undefined : serviceModal}
          onClose={() => setServiceModal(null)}
          onSave={saveService}
        />
      )}

      {detailService && (
        <ServiceDetailModal
          service={detailService}
          allocations={state.allocations.filter(
            (a) => a.serviceId === detailService.id,
          )}
          canManage={canManage}
          onClose={() => setDetailServiceId(null)}
          onEdit={(srv) => {
            setDetailServiceId(null);
            setServiceModal(srv);
          }}
          onAllocate={(srv) => {
            setDetailServiceId(null);
            setAllocModalService(srv);
          }}
        />
      )}

      {allocModalService && (
        <ServiceAllocationModal
          services={state.services}
          projects={projects}
          initialService={
            allocModalService === "choose" ? undefined : allocModalService
          }
          onClose={() => setAllocModalService(null)}
          onSave={createAllocation}
        />
      )}
    </section>
  );
}
