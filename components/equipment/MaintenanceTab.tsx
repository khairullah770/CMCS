"use client";

import { FormEvent, useMemo, useState } from "react";
import { CheckCircle2, Plus, Search, Wrench, X } from "lucide-react";
import { useEquipmentWorkspace } from "../../lib/context/EquipmentContext";
import { formatCurrency } from "../../lib/equipment-logic";
import { MaintenanceStatus, MaintenanceType } from "../../lib/equipment-types";

function MaintenanceModal({ onClose }: { onClose: () => void }) {
  const { state, saveMaintenanceLog } = useEquipmentWorkspace();
  const today = new Date().toISOString().slice(0, 10);

  const [internalEquipmentId, setInternalEquipmentId] = useState(
    state.internalEquipment[0]?.id ?? "",
  );
  const [maintenanceType, setMaintenanceType] = useState<MaintenanceType>("Repair");
  const [issueTitle, setIssueTitle] = useState("");
  const [serviceDate, setServiceDate] = useState(today);
  const [vendorOrTechnician, setVendorOrTechnician] = useState("");
  const [cost, setCost] = useState("0");
  const [status, setStatus] = useState<MaintenanceStatus>("In Progress");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    const item = state.internalEquipment.find((i) => i.id === internalEquipmentId);
    const res = saveMaintenanceLog({
      internalEquipmentId,
      equipmentName: item?.name ?? "",
      maintenanceType,
      issueTitle: issueTitle.trim(),
      serviceDate,
      completionDate: status === "Completed" ? serviceDate : undefined,
      vendorOrTechnician: vendorOrTechnician.trim(),
      cost: Math.max(0, Number(cost) || 0),
      currency: "USD",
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
      <div className="dialog" role="dialog" aria-modal="true">
        <div className="dialog-head">
          <div>
            <span className="eyebrow">MAINTENANCE & REPAIRS</span>
            <h2>Log Equipment Service</h2>
            <p>
              Logging an active repair marks the internal item as &quot;Under Maintenance&quot; so
              it cannot be double-booked.
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="dialog-form" onSubmit={submit}>
          <div className="eqp-form-grid">
            <label>
              <span>Internal Equipment *</span>
              <select
                value={internalEquipmentId}
                onChange={(e) => setInternalEquipmentId(e.target.value)}
              >
                {state.internalEquipment.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.code} · {eq.name} ({eq.status})
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Service Type</span>
              <select
                value={maintenanceType}
                onChange={(e) => setMaintenanceType(e.target.value as MaintenanceType)}
              >
                <option value="Repair">Repair</option>
                <option value="Preventive Service">Preventive Service</option>
                <option value="Calibration">Calibration</option>
                <option value="Inspection">Inspection</option>
              </select>
            </label>
            <label>
              <span>Issue / Service Summary *</span>
              <input
                value={issueTitle}
                onChange={(e) => setIssueTitle(e.target.value)}
                placeholder="e.g. SDI board repair / Firmware update"
              />
            </label>
            <label>
              <span>Service Date *</span>
              <input
                type="date"
                value={serviceDate}
                onChange={(e) => setServiceDate(e.target.value)}
              />
            </label>
            <label>
              <span>Technician / Service Vendor</span>
              <input
                value={vendorOrTechnician}
                onChange={(e) => setVendorOrTechnician(e.target.value)}
                placeholder="e.g. Shoaib Ahmad (CMCS Technical)"
              />
            </label>
            <label>
              <span>Maintenance Cost (USD)</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
              />
            </label>
            <label>
              <span>Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as MaintenanceStatus)}
              >
                <option value="Scheduled">Scheduled</option>
                <option value="In Progress">In Progress (Sets Under Maintenance)</option>
                <option value="Completed">Completed</option>
              </select>
            </label>
          </div>
          <label>
            <span>Service Notes</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          {error && <p className="field-error">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-button">
              Save Service Record
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function MaintenanceTab() {
  const { state, canManageOperations, completeMaintenanceLog } = useEquipmentWorkspace();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [showModal, setShowModal] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.maintenanceLogs.filter((m) => {
      const matchQ =
        !q ||
        m.code.toLowerCase().includes(q) ||
        m.equipmentName.toLowerCase().includes(q) ||
        m.issueTitle.toLowerCase().includes(q) ||
        m.vendorOrTechnician.toLowerCase().includes(q);
      const matchS = statusFilter === "All" || m.status === statusFilter;
      return matchQ && matchS;
    });
  }, [search, state.maintenanceLogs, statusFilter]);

  const totalCost = filtered.reduce((sum, m) => sum + m.cost, 0);

  return (
    <div className="eqp-tab-stack">
      <div className="eqp-toolbar panel">
        <div className="eqp-search-box">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search maintenance by equipment, issue, technician..."
          />
        </div>
        <div className="eqp-toolbar-controls">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="All">All statuses</option>
            <option value="Scheduled">Scheduled</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
          </select>
          {canManageOperations && (
            <button
              type="button"
              className="primary-button"
              onClick={() => setShowModal(true)}
            >
              <Plus size={14} /> Log Maintenance
            </button>
          )}
        </div>
      </div>

      <div className="panel eqp-table-panel">
        <div className="eqp-panel-header">
          <div>
            <h3>Internal Equipment Service & Repair History ({filtered.length})</h3>
            <p>Filtered maintenance spend: {formatCurrency(totalCost)}</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Equipment</th>
                <th>Type</th>
                <th>Issue / Service</th>
                <th>Service Date</th>
                <th>Technician / Vendor</th>
                <th>Cost</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((m) => (
                <tr key={m.id}>
                  <td className="eqp-code-mono">{m.code}</td>
                  <td>
                    <strong>{m.equipmentName}</strong>
                  </td>
                  <td>{m.maintenanceType}</td>
                  <td>
                    <div className="eqp-cell-stack">
                      <span>{m.issueTitle}</span>
                      {m.notes && <small>{m.notes}</small>}
                    </div>
                  </td>
                  <td>
                    <div className="eqp-cell-stack">
                      <span>{m.serviceDate}</span>
                      {m.completionDate && <small>Done: {m.completionDate}</small>}
                    </div>
                  </td>
                  <td>{m.vendorOrTechnician || "Internal"}</td>
                  <td>{formatCurrency(m.cost, m.currency)}</td>
                  <td>
                    <span
                      className={`eqp-status-badge ${
                        m.status === "Completed"
                          ? "is-available"
                          : m.status === "In Progress"
                          ? "is-maintenance"
                          : "is-booked"
                      }`}
                    >
                      {m.status}
                    </span>
                  </td>
                  <td>
                    {canManageOperations && m.status !== "Completed" && (
                      <button
                        type="button"
                        className="secondary-button eqp-compact-btn"
                        onClick={() =>
                          completeMaintenanceLog(m.id, new Date().toISOString().slice(0, 10))
                        }
                      >
                        <CheckCircle2 size={13} /> Mark Complete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="eqp-empty-mini">
              <Wrench size={16} /> No maintenance records found.
            </div>
          )}
        </div>
      </div>

      {showModal && <MaintenanceModal onClose={() => setShowModal(false)} />}
    </div>
  );
}
