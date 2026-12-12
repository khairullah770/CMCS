"use client";

import { ChangeEvent, FormEvent, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  Image as ImageIcon,
  Layers,
  Plus,
  Search,
  Trash2,
  Truck,
  Upload,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { useEquipmentWorkspace } from "../../lib/context/EquipmentContext";
import {
  InternalEquipmentItem,
  InternalEquipmentStatus,
  ObVanDetails,
  ObVanInstalledItem,
} from "../../lib/equipment-types";
import {
  escapeCsvCell,
  formatCurrency,
  getAvailableUnitsForDate,
} from "../../lib/equipment-logic";

const INTERNAL_STATUSES: InternalEquipmentStatus[] = [
  "Available",
  "Booked",
  "Under Maintenance",
  "Lost",
];

function statusClass(status: InternalEquipmentStatus): string {
  switch (status) {
    case "Available":
      return "is-available";
    case "Booked":
      return "is-booked";
    case "Under Maintenance":
      return "is-maintenance";
    case "Lost":
      return "is-lost";
  }
}

function StatusIcon({ status }: { status: InternalEquipmentStatus }) {
  switch (status) {
    case "Available":
      return <CheckCircle2 size={12} />;
    case "Booked":
      return <Clock size={12} />;
    case "Under Maintenance":
      return <Wrench size={12} />;
    case "Lost":
      return <XCircle size={12} />;
  }
}

function InternalEquipmentModal({
  item,
  onClose,
}: {
  item?: InternalEquipmentItem;
  onClose: () => void;
}) {
  const { saveInternalEquipment } = useEquipmentWorkspace();
  const [name, setName] = useState(item?.name ?? "");
  const [brand, setBrand] = useState(item?.brand ?? "");
  const [model, setModel] = useState(item?.model ?? "");
  const [serialNumber, setSerialNumber] = useState(item?.serialNumber ?? "");
  const [quantity, setQuantity] = useState(String(item?.quantity ?? 1));
  const [status, setStatus] = useState<InternalEquipmentStatus>(
    item?.status ?? "Available",
  );
  const [initialValue, setInitialValue] = useState(String(item?.initialValue ?? 0));
  const [currency, setCurrency] = useState(item?.currency ?? "USD");
  const [isObVan, setIsObVan] = useState(
    Boolean(item?.obVanDetails || item?.category === "OB Van"),
  );
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [image, setImage] = useState(item?.image ?? "");
  const [error, setError] = useState("");

  const [obVan, setObVan] = useState<ObVanDetails>(
    item?.obVanDetails ?? {
      unitCode: "OBV-02",
      plateNumber: "",
      vehicleModel: "",
      chassisNumber: "",
      transmissionSystem: "",
      powerSystem: "",
      crewCapacity: 4,
      notes: "",
    },
  );

  function handleImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImage(typeof reader.result === "string" ? reader.result : "");
    reader.readAsDataURL(file);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const res = saveInternalEquipment({
      id: item?.id,
      code: item?.code,
      name: name.trim(),
      categoryId: "",
      category: "",
      brand: brand.trim(),
      model: model.trim(),
      serialNumber: serialNumber.trim(),
      quantity: Math.max(1, Number(quantity) || 1),
      status,
      image: image || undefined,
      initialValue: Math.max(0, Number(initialValue) || 0),
      currency,
      company: "Chinar",
      functions: [],
      ata: item?.ata ?? false,
      ataInformation: item?.ataInformation ?? "",
      notes: notes.trim(),
      obVanDetails: isObVan ? obVan : undefined,
      installedEquipment: isObVan ? item?.installedEquipment ?? [] : undefined,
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
            <span className="eyebrow">{item ? item.code : "NEW INTERNAL ASSET"}</span>
            <h2>{item ? `Edit ${item.name}` : "Add Company-Owned Equipment"}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="dialog-form" onSubmit={handleSubmit}>
          <div className="eqp-form-grid">
            <label>
              <span>Equipment Name *</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Sony FX6 Camera or OB Van 02"
              />
            </label>

            <label>
              <span>Brand</span>
              <input
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. Sony, Aputure, Mercedes-Benz"
              />
            </label>

            <label>
              <span>Model</span>
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="e.g. ILME-FX6V"
              />
            </label>

            <label>
              <span>Serial Number</span>
              <input
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="Serial / Chassis ID"
              />
            </label>

            <label>
              <span>Owned Quantity *</span>
              <input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>

            <label>
              <span>Availability Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as InternalEquipmentStatus)}
              >
                {INTERNAL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Unit Purchase Value (USD)</span>
              <input
                type="number"
                min={0}
                value={initialValue}
                onChange={(e) => setInitialValue(e.target.value)}
              />
            </label>

            <label>
              <span>Currency</span>
              <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                <option value="USD">USD</option>
                <option value="AFN">AFN</option>
              </select>
            </label>
          </div>

          {isObVan && (
            <div className="eqp-subpanel">
              <div className="eqp-subpanel-head">
                <Truck size={15} />
                <strong>OB Van Vehicle & Broadcast Specifications</strong>
              </div>
              <div className="eqp-form-grid">
                <label>
                  <span>OB Van Unit Code</span>
                  <input
                    value={obVan.unitCode}
                    onChange={(e) => setObVan({ ...obVan, unitCode: e.target.value })}
                    placeholder="e.g. OBV-01"
                  />
                </label>
                <label>
                  <span>Registration Plate</span>
                  <input
                    value={obVan.plateNumber}
                    onChange={(e) => setObVan({ ...obVan, plateNumber: e.target.value })}
                    placeholder="e.g. KBL-4821-B"
                  />
                </label>
                <label>
                  <span>Vehicle Make / Model</span>
                  <input
                    value={obVan.vehicleModel}
                    onChange={(e) => setObVan({ ...obVan, vehicleModel: e.target.value })}
                  />
                </label>
                <label>
                  <span>Crew Capacity</span>
                  <input
                    type="number"
                    min={1}
                    value={obVan.crewCapacity}
                    onChange={(e) =>
                      setObVan({ ...obVan, crewCapacity: Math.max(1, Number(e.target.value) || 1) })
                    }
                  />
                </label>
                <label>
                  <span>Transmission / Uplink</span>
                  <input
                    value={obVan.transmissionSystem}
                    onChange={(e) => setObVan({ ...obVan, transmissionSystem: e.target.value })}
                    placeholder="e.g. 6-Cam HD/SDI + Ku-Band"
                  />
                </label>
                <label>
                  <span>Power / Generator Specs</span>
                  <input
                    value={obVan.powerSystem}
                    onChange={(e) => setObVan({ ...obVan, powerSystem: e.target.value })}
                    placeholder="e.g. 15kVA Silent Diesel + UPS"
                  />
                </label>
              </div>
            </div>
          )}

          <div className="eqp-form-grid">
            <label className="eqp-checkbox-inline">
              <input
                type="checkbox"
                checked={isObVan}
                onChange={(e) => setIsObVan(e.target.checked)}
              />
              <span>OB Van / Mobile Broadcast Unit</span>
            </label>
          </div>

          <label>
            <span>Operational Notes</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Condition notes, included cables/cases, storage bay..."
            />
          </label>

          <div className="eqp-upload-row">
            <label className="upload-field">
              <span>Asset Photo</span>
              <div>
                <Upload size={14} /> Upload Image
                <input type="file" accept="image/*" hidden onChange={handleImage} />
              </div>
            </label>
            {image && (
              <div className="eqp-img-preview">
                <img src={image} alt={name || "Equipment preview"} />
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
              {item ? "Save Changes" : "Register Equipment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function InternalEquipmentDetailModal({
  itemId,
  onClose,
  onEdit,
}: {
  itemId: string;
  onClose: () => void;
  onEdit: (item: InternalEquipmentItem) => void;
}) {
  const {
    state,
    canManageOperations,
    addObVanInstalledItem,
    updateObVanInstalledItem,
    removeObVanInstalledItem,
  } = useEquipmentWorkspace();

  const item = state.internalEquipment.find((i) => i.id === itemId);
  const [instName, setInstName] = useState("");
  const [instCategory, setInstCategory] = useState("");
  const [instBrandModel, setInstBrandModel] = useState("");
  const [instSerial, setInstSerial] = useState("");
  const [instQty, setInstQty] = useState("1");
  const [instNotes, setInstNotes] = useState("");
  const [instLinkedId, setInstLinkedId] = useState("");
  const [error, setError] = useState("");

  if (!item) return null;

  const isObVan = Boolean(item.obVanDetails || item.category === "OB Van");
  const itemBookings = state.bookings.filter((b) => b.internalEquipmentId === item.id);
  const itemMaintenance = state.maintenanceLogs.filter(
    (m) => m.internalEquipmentId === item.id,
  );

  function handleAddInstalled(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    const res = addObVanInstalledItem(item.id, {
      linkedInternalEquipmentId: instLinkedId || undefined,
      name: instName.trim(),
      category: instCategory.trim(),
      brandModel: instBrandModel.trim(),
      serialNumber: instSerial.trim(),
      quantity: Math.max(1, Number(instQty) || 1),
      status: "Operational",
      notes: instNotes.trim(),
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setInstName("");
    setInstCategory("");
    setInstBrandModel("");
    setInstSerial("");
    setInstQty("1");
    setInstNotes("");
    setInstLinkedId("");
    setError("");
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog eqp-modal-wide" role="dialog" aria-modal="true">
        <div className="dialog-head">
          <div>
            <span className="eyebrow">
              {item.code}{isObVan ? " · OB Van" : ""}
            </span>
            <h2>{item.name}</h2>
            <p>
              {item.brand || "CMCS"} {item.model ? `· ${item.model}` : ""} · Serial{" "}
              <span className="eqp-code-mono">{item.serialNumber || "N/A"}</span>
            </p>
          </div>
          <div className="eqp-modal-head-actions">
            {canManageOperations && (
              <button type="button" className="secondary-button" onClick={() => onEdit(item)}>
                <Edit3 size={14} /> Edit
              </button>
            )}
            <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="eqp-detail-body">
          <div className="eqp-detail-metrics">
            <div>
              <small>Status</small>
              <span className={`eqp-status-badge ${statusClass(item.status)}`}>
                <StatusIcon status={item.status} /> {item.status}
              </span>
            </div>
            <div>
              <small>Owned Units</small>
              <strong>{item.quantity} unit(s)</strong>
            </div>
            <div>
              <small>Asset Value</small>
              <strong>{formatCurrency(item.initialValue, item.currency)}</strong>
            </div>
            <div>
              <small>Company</small>
              <strong>Chinar</strong>
            </div>
          </div>

          {item.notes && (
            <div className="eqp-note-box">
              <strong>Notes:</strong> {item.notes}
            </div>
          )}

          {isObVan && (
            <div className="eqp-subpanel">
              <div className="eqp-subpanel-head">
                <Truck size={15} />
                <strong>OB Van Unit & Installed Equipment</strong>
              </div>
              {item.obVanDetails && (
                <div className="eqp-obvan-specs">
                  <div>
                    <small>Unit / Plate</small>
                    <strong>
                      {item.obVanDetails.unitCode} · {item.obVanDetails.plateNumber || "N/A"}
                    </strong>
                  </div>
                  <div>
                    <small>Vehicle</small>
                    <strong>{item.obVanDetails.vehicleModel || "N/A"}</strong>
                  </div>
                  <div>
                    <small>Transmission</small>
                    <strong>{item.obVanDetails.transmissionSystem || "N/A"}</strong>
                  </div>
                  <div>
                    <small>Power / Crew</small>
                    <strong>
                      {item.obVanDetails.powerSystem || "Standard"} ({item.obVanDetails.crewCapacity} crew)
                    </strong>
                  </div>
                </div>
              )}

              <div className="eqp-installed-list">
                <h4>Installed Broadcast Systems ({item.installedEquipment?.length ?? 0})</h4>
                {(item.installedEquipment ?? []).map((inst) => (
                  <div className="eqp-installed-row" key={inst.id}>
                    <div>
                      <strong>{inst.name}</strong>
                      <small>
                        {[inst.category, inst.brandModel || "Standard", `S/N ${inst.serialNumber || "—"}`, `Qty ${inst.quantity}`]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </div>
                    <div className="eqp-installed-actions">
                      {canManageOperations ? (
                        <>
                          <select
                            value={inst.status}
                            onChange={(e) =>
                              updateObVanInstalledItem(item.id, {
                                ...inst,
                                status: e.target.value as ObVanInstalledItem["status"],
                              })
                            }
                          >
                            <option value="Operational">Operational</option>
                            <option value="Needs Service">Needs Service</option>
                            <option value="Removed">Removed</option>
                          </select>
                          <button
                            type="button"
                            className="icon-button danger-text"
                            onClick={() => removeObVanInstalledItem(item.id, inst.id)}
                            aria-label={`Remove ${inst.name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      ) : (
                        <span className="eqp-status-badge is-booked">{inst.status}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {canManageOperations && (
                <form className="eqp-installed-form" onSubmit={handleAddInstalled}>
                  <h5>Record Installed OB Van Equipment</h5>
                  <div className="eqp-form-grid">
                    <label>
                      <span>Link Existing Asset (Optional)</span>
                      <select
                        value={instLinkedId}
                        onChange={(e) => {
                          const selected = state.internalEquipment.find(
                            (eq) => eq.id === e.target.value,
                          );
                          setInstLinkedId(e.target.value);
                          if (selected) {
                            setInstName(selected.name);
                            setInstBrandModel(`${selected.brand} ${selected.model}`.trim());
                            setInstSerial(selected.serialNumber);
                          }
                        }}
                      >
                        <option value="">— Manual entry —</option>
                        {state.internalEquipment
                          .filter((eq) => eq.id !== item.id)
                          .map((eq) => (
                            <option key={eq.id} value={eq.id}>
                              {eq.code} · {eq.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      <span>Installed Equipment Name *</span>
                      <input
                        value={instName}
                        onChange={(e) => setInstName(e.target.value)}
                        placeholder="e.g. Rack Matrix Intercom"
                      />
                    </label>
                    <label>
                      <span>Subsystem / Role</span>
                      <input
                        value={instCategory}
                        onChange={(e) => setInstCategory(e.target.value)}
                        placeholder="e.g. Vision Mixing, Comms"
                      />
                    </label>
                    <label>
                      <span>Brand / Model</span>
                      <input
                        value={instBrandModel}
                        onChange={(e) => setInstBrandModel(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Serial Number</span>
                      <input
                        value={instSerial}
                        onChange={(e) => setInstSerial(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Quantity</span>
                      <input
                        type="number"
                        min={1}
                        value={instQty}
                        onChange={(e) => setInstQty(e.target.value)}
                      />
                    </label>
                  </div>
                  <label>
                    <span>Notes</span>
                    <input
                      value={instNotes}
                      onChange={(e) => setInstNotes(e.target.value)}
                      placeholder="Rack slot or installation remarks"
                    />
                  </label>
                  {error && <p className="field-error">{error}</p>}
                  <div className="eqp-inline-end">
                    <button type="submit" className="secondary-button">
                      <Plus size={14} /> Add Installed Equipment
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          <div className="eqp-history-split">
            <div className="eqp-subpanel">
              <div className="eqp-subpanel-head">
                <Layers size={15} />
                <strong>Project Bookings ({itemBookings.length})</strong>
              </div>
              {itemBookings.length === 0 ? (
                <p className="eqp-muted-text">No direct project bookings recorded.</p>
              ) : (
                itemBookings.map((b) => (
                  <div className="eqp-mini-row" key={b.id}>
                    <div>
                      <strong>{b.projectName}</strong>
                      <small>
                        {b.usageStartDate} → {b.usageEndDate} · Qty {b.quantity}
                      </small>
                    </div>
                    <span className="eqp-status-badge is-booked">{b.status}</span>
                  </div>
                ))
              )}
            </div>

            <div className="eqp-subpanel">
              <div className="eqp-subpanel-head">
                <Wrench size={15} />
                <strong>Maintenance History ({itemMaintenance.length})</strong>
              </div>
              {itemMaintenance.length === 0 ? (
                <p className="eqp-muted-text">No repairs or services recorded.</p>
              ) : (
                itemMaintenance.map((m) => (
                  <div className="eqp-mini-row" key={m.id}>
                    <div>
                      <strong>{m.issueTitle}</strong>
                      <small>
                        {m.serviceDate} · {formatCurrency(m.cost, m.currency)}
                      </small>
                    </div>
                    <span
                      className={`eqp-status-badge ${
                        m.status === "Completed" ? "is-available" : "is-maintenance"
                      }`}
                    >
                      {m.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function InternalEquipmentTab() {
  const { state, canManageOperations, deleteInternalEquipment } = useEquipmentWorkspace();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [editingItem, setEditingItem] = useState<InternalEquipmentItem | "new" | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

  const today = new Date().toISOString().slice(0, 10);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.internalEquipment.filter((item) => {
      const matchQuery =
        !q ||
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.model.toLowerCase().includes(q) ||
        item.serialNumber.toLowerCase().includes(q);
      const matchStatus = statusFilter === "All" || item.status === statusFilter;
      return matchQuery && matchStatus;
    });
  }, [search, state.internalEquipment, statusFilter]);

  function exportCsv() {
    const headers = [
      "ID",
      "Name",
      "Brand",
      "Model",
      "Serial Number",
      "Quantity",
      "Free Units Today",
      "Status",
      "Company",
      "Initial Value",
      "Notes",
    ];
    const rows = filtered.map((item) => {
      const { availableUnits } = getAvailableUnitsForDate(
        item,
        state.bookings,
        state.kits,
        today,
      );
      return [
        item.code,
        item.name,
        item.brand,
        item.model,
        item.serialNumber,
        item.quantity,
        availableUnits,
        item.status,
        item.company,
        item.initialValue,
        item.notes,
      ];
    });
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cmcs-internal-equipment-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleDelete(id: string) {
    const res = deleteInternalEquipment(id);
    if (!res.ok) {
      setActionError(res.error);
    } else {
      setActionError("");
    }
    setConfirmDeleteId(null);
  }

  return (
    <div className="eqp-tab-stack">
      <div className="eqp-toolbar panel">
        <div className="eqp-search-box">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ID, name, brand, model, serial..."
          />
        </div>
        <div className="eqp-toolbar-controls">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="All">All statuses</option>
            {INTERNAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <button type="button" className="secondary-button" onClick={exportCsv}>
            <Download size={15} /> Export
          </button>
          {canManageOperations && (
            <button
              type="button"
              className="primary-button"
              onClick={() => setEditingItem("new")}
            >
              <Plus size={15} /> Add Equipment
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="eqp-alert-banner is-error">
          <AlertTriangle size={16} />
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError("")} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="panel eqp-table-panel">
        <div className="eqp-panel-header">
          <div>
            <h3>Company-Owned Internal Equipment</h3>
            <p>
              Showing {filtered.length} company-owned asset{filtered.length === 1 ? "" : "s"}
            </p>
          </div>
        </div>

        <div className="table-wrap eqp-desktop-table">
          <table className="data-table eqp-data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Equipment</th>
                <th>Brand / Model</th>
                <th>Serial No.</th>
                <th>Qty / Free</th>
                <th>Value</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const { availableUnits } = getAvailableUnitsForDate(
                  item,
                  state.bookings,
                  state.kits,
                  today,
                );
                const isObVan = Boolean(item.obVanDetails || item.category === "OB Van");
                return (
                  <tr key={item.id}>
                    <td className="eqp-code-mono">{item.code}</td>
                    <td>
                      <div className="eqp-asset-cell">
                        <span className="eqp-thumb">
                          {item.image ? (
                            <img src={item.image} alt={item.name} />
                          ) : isObVan ? (
                            <Truck size={15} />
                          ) : (
                            <ImageIcon size={15} />
                          )}
                        </span>
                        <div>
                          <button
                            type="button"
                            className="eqp-row-link"
                            onClick={() => setViewingId(item.id)}
                          >
                            {item.name}
                          </button>
                          <small>
                            {isObVan && item.obVanDetails
                              ? `${item.obVanDetails.unitCode} · ${item.installedEquipment?.length ?? 0} installed items`
                              : "Chinar"}
                          </small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="eqp-cell-stack">
                        <span>{item.brand || "—"}</span>
                        <small>{item.model || ""}</small>
                      </div>
                    </td>
                    <td className="eqp-code-mono">{item.serialNumber || "—"}</td>
                    <td>
                      <div className="eqp-cell-stack">
                        <strong>{item.quantity} owned</strong>
                        <small>{availableUnits} free today</small>
                      </div>
                    </td>
                    <td>{formatCurrency(item.initialValue, item.currency)}</td>
                    <td>
                      <span className={`eqp-status-badge ${statusClass(item.status)}`}>
                        <StatusIcon status={item.status} /> {item.status}
                      </span>
                    </td>
                    <td>
                      {confirmDeleteId === item.id ? (
                        <div className="eqp-confirm-inline">
                          <button
                            type="button"
                            className="eqp-danger-btn"
                            onClick={() => handleDelete(item.id)}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            className="eqp-cancel-mini"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="eqp-actions">
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => setViewingId(item.id)}
                            title="Inspect details"
                          >
                            <Eye size={14} />
                          </button>
                          {canManageOperations && (
                            <>
                              <button
                                type="button"
                                className="icon-button"
                                onClick={() => setEditingItem(item)}
                                title="Edit equipment"
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                type="button"
                                className="icon-button danger-text"
                                onClick={() => setConfirmDeleteId(item.id)}
                                title="Delete equipment"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile responsive cards */}
        <div className="eqp-mobile-cards">
          {filtered.map((item) => {
            const { availableUnits } = getAvailableUnitsForDate(
              item,
              state.bookings,
              state.kits,
              today,
            );
            return (
              <div className="eqp-mobile-card" key={item.id}>
                <div className="eqp-mobile-card-top">
                  <div>
                    <span className="eqp-code-mono">{item.code}</span>
                    <h4>{item.name}</h4>
                    <small>
                      {[item.brand, item.model].filter(Boolean).join(" ") || "Chinar"}
                    </small>
                  </div>
                  <span className={`eqp-status-badge ${statusClass(item.status)}`}>
                    {item.status}
                  </span>
                </div>
                <div className="eqp-mobile-meta">
                  <span>Qty: {item.quantity} ({availableUnits} free)</span>
                  <span>Serial: {item.serialNumber || "—"}</span>
                  <span>Value: {formatCurrency(item.initialValue, item.currency)}</span>
                </div>
                <div className="eqp-mobile-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setViewingId(item.id)}
                  >
                    <Eye size={14} /> Details
                  </button>
                  {canManageOperations && (
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => setEditingItem(item)}
                    >
                      <Edit3 size={14} /> Edit
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {filtered.length === 0 && (
          <div className="empty-state">
            <Search size={26} />
            <h3>No internal equipment found</h3>
            <p>Adjust your search or status filter, or register a new item.</p>
          </div>
        )}
      </div>

      {editingItem && (
        <InternalEquipmentModal
          item={editingItem === "new" ? undefined : editingItem}
          onClose={() => setEditingItem(null)}
        />
      )}
      {viewingId && (
        <InternalEquipmentDetailModal
          itemId={viewingId}
          onClose={() => setViewingId(null)}
          onEdit={(item) => {
            setViewingId(null);
            setEditingItem(item);
          }}
        />
      )}
    </div>
  );
}
