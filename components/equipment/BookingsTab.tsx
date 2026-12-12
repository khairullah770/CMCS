"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Plus,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { useEquipmentWorkspace } from "../../lib/context/EquipmentContext";
import { checkInternalBookingAvailability } from "../../lib/equipment-logic";
import { EquipmentBookingStatus } from "../../lib/equipment-types";
import { Project } from "../../lib/types";

function bookingBadgeClass(status: EquipmentBookingStatus) {
  switch (status) {
    case "Booked":
      return "is-booked";
    case "Collected":
    case "In Use":
      return "is-maintenance";
    case "Returned":
      return "is-available";
    case "Cancelled":
      return "is-lost";
  }
}

function CreateBookingModal({
  projects,
  onClose,
}: {
  projects: Project[];
  onClose: () => void;
}) {
  const { state, createBooking } = useEquipmentWorkspace();
  const today = new Date().toISOString().slice(0, 10);

  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [allocationType, setAllocationType] = useState<"Internal" | "Kit" | "External">(
    "Internal",
  );
  const [internalEquipmentId, setInternalEquipmentId] = useState(
    state.internalEquipment[0]?.id ?? "",
  );
  const [kitId, setKitId] = useState(state.kits[0]?.id ?? "");
  const [externalRentalId, setExternalRentalId] = useState(
    state.externalRentals[0]?.id ?? "",
  );
  const [quantity, setQuantity] = useState("1");
  const [bookingDate, setBookingDate] = useState(today);
  const [collectionDate, setCollectionDate] = useState(today);
  const [usageStartDate, setUsageStartDate] = useState(today);
  const [usageEndDate, setUsageEndDate] = useState(today);
  const [returnDate, setReturnDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  // Live availability & double-booking check!
  const availability = useMemo(
    () =>
      checkInternalBookingAvailability({
        allocationType,
        internalEquipmentId: allocationType === "Internal" ? internalEquipmentId : undefined,
        kitId: allocationType === "Kit" ? kitId : undefined,
        requestedQuantity: Math.max(1, Number(quantity) || 1),
        usageStartDate,
        usageEndDate,
        internalEquipment: state.internalEquipment,
        kits: state.kits,
        bookings: state.bookings,
      }),
    [
      allocationType,
      internalEquipmentId,
      kitId,
      quantity,
      state.bookings,
      state.internalEquipment,
      state.kits,
      usageEndDate,
      usageStartDate,
    ],
  );

  function submit(e: FormEvent) {
    e.preventDefault();
    const project = projects.find((p) => p.id === projectId);
    const res = createBooking({
      projectId,
      projectName: project?.name ?? "CMCS Project",
      allocationType,
      internalEquipmentId: allocationType === "Internal" ? internalEquipmentId : undefined,
      kitId: allocationType === "Kit" ? kitId : undefined,
      externalRentalId: allocationType === "External" ? externalRentalId : undefined,
      quantity: Math.max(1, Number(quantity) || 1),
      bookingDate,
      collectionDate,
      usageStartDate,
      usageEndDate,
      returnDate,
      notes,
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
            <span className="eyebrow">PROJECT EQUIPMENT BOOKING</span>
            <h2>Allocate Equipment to Project</h2>
            <p>
              Real-time availability check prevents overlapping double-bookings for internal
              equipment and rate cards.
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="dialog-form" onSubmit={submit}>
          <div className="eqp-form-grid">
            <label>
              <span>CMCS Project *</span>
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Allocation Source *</span>
              <select
                value={allocationType}
                onChange={(e) =>
                  setAllocationType(e.target.value as "Internal" | "Kit" | "External")
                }
              >
                <option value="Internal">Internal Equipment (Company Owned)</option>
                <option value="Kit">Rate Card (Virtual Bundle)</option>
                <option value="External">External Rental Transaction</option>
              </select>
            </label>

            {allocationType === "Internal" && (
              <label>
                <span>Internal Equipment *</span>
                <select
                  value={internalEquipmentId}
                  onChange={(e) => setInternalEquipmentId(e.target.value)}
                >
                  {state.internalEquipment.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.code} · {eq.name} ({eq.quantity} owned · {eq.status})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {allocationType === "Kit" && (
              <label>
                <span>Rate Card *</span>
                <select value={kitId} onChange={(e) => setKitId(e.target.value)}>
                  {state.kits.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.code} · {k.name} ({k.items.length} items)
                    </option>
                  ))}
                </select>
              </label>
            )}

            {allocationType === "External" && (
              <label>
                <span>External Rental *</span>
                <select
                  value={externalRentalId}
                  onChange={(e) => setExternalRentalId(e.target.value)}
                >
                  {state.externalRentals.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.code} · {r.equipmentName} ({r.supplierName})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label>
              <span>Quantity *</span>
              <input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>

            <label>
              <span>Booking Date</span>
              <input
                type="date"
                value={bookingDate}
                onChange={(e) => setBookingDate(e.target.value)}
              />
            </label>
            <label>
              <span>Collection Date</span>
              <input
                type="date"
                value={collectionDate}
                onChange={(e) => setCollectionDate(e.target.value)}
              />
            </label>
            <label>
              <span>Usage Start Date *</span>
              <input
                type="date"
                value={usageStartDate}
                onChange={(e) => setUsageStartDate(e.target.value)}
              />
            </label>
            <label>
              <span>Usage End Date *</span>
              <input
                type="date"
                value={usageEndDate}
                onChange={(e) => setUsageEndDate(e.target.value)}
              />
            </label>
            <label>
              <span>Expected Return Date *</span>
              <input
                type="date"
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
              />
            </label>
          </div>

          {allocationType !== "External" && (
            <div
              className={`eqp-availability-box ${
                availability.available ? "is-ok" : "is-conflict"
              }`}
            >
              {availability.available ? (
                <div className="eqp-avail-row">
                  <CheckCircle2 size={17} />
                  <div>
                    <strong>No Double-Booking Conflicts Detected</strong>
                    <small>
                      Requested units are free for {usageStartDate} through {usageEndDate}.
                    </small>
                  </div>
                </div>
              ) : (
                <div className="eqp-conflict-list">
                  <div className="eqp-avail-row">
                    <ShieldAlert size={17} />
                    <strong>Booking Blocked — Inventory Conflict</strong>
                  </div>
                  {availability.conflicts.map((c) => (
                    <div className="eqp-conflict-item" key={c.equipmentId}>
                      <p>{c.reason}</p>
                      {c.conflictingBookings.map((cb) => (
                        <small key={cb.bookingCode}>
                          Conflict: {cb.bookingCode} ({cb.projectName}) · {cb.usageStartDate} →{" "}
                          {cb.usageEndDate} ({cb.quantity} unit)
                        </small>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <label>
            <span>Allocation / Dispatch Notes</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>

          {error && <p className="field-error">{error}</p>}

          <div className="dialog-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="primary-button"
              disabled={allocationType !== "External" && !availability.available}
            >
              Confirm Project Booking
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function BookingsTab({ projects }: { projects: Project[] }) {
  const { state, canManageOperations, updateBookingStatus } = useEquipmentWorkspace();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [showCreate, setShowCreate] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.bookings.filter((b) => {
      const matchQ =
        !q ||
        b.code.toLowerCase().includes(q) ||
        b.projectName.toLowerCase().includes(q) ||
        b.itemLabel.toLowerCase().includes(q);
      const matchS = statusFilter === "All" || b.status === statusFilter;
      return matchQ && matchS;
    });
  }, [search, state.bookings, statusFilter]);

  return (
    <div className="eqp-tab-stack">
      <div className="eqp-toolbar panel">
        <div className="eqp-search-box">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bookings by code, project, or equipment..."
          />
        </div>
        <div className="eqp-toolbar-controls">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="All">All statuses</option>
            <option value="Booked">Booked</option>
            <option value="Collected">Collected</option>
            <option value="In Use">In Use</option>
            <option value="Returned">Returned</option>
            <option value="Cancelled">Cancelled</option>
          </select>
          {canManageOperations && (
            <button
              type="button"
              className="primary-button"
              onClick={() => setShowCreate(true)}
            >
              <Plus size={14} /> Book Equipment
            </button>
          )}
        </div>
      </div>

      <div className="panel eqp-table-panel">
        <div className="eqp-panel-header">
          <div>
            <h3>Project Equipment Bookings ({filtered.length})</h3>
            <p>
              Tracks booking, collection, usage, and return dates with overlap conflict
              prevention
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Project</th>
                <th>Equipment / Rate Card</th>
                <th>Source</th>
                <th>Qty</th>
                <th>Booked / Collected</th>
                <th>Usage Period</th>
                <th>Return Date</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((b) => (
                <tr key={b.id}>
                  <td className="eqp-code-mono">{b.code}</td>
                  <td>
                    <strong>{b.projectName}</strong>
                  </td>
                  <td>{b.itemLabel}</td>
                  <td>
                    <span className="eqp-cat-tag">
                      {b.allocationType === "Kit" ? "Rate Card" : b.allocationType}
                    </span>
                  </td>
                  <td>{b.quantity}</td>
                  <td>
                    <div className="eqp-cell-stack">
                      <span>Book: {b.bookingDate}</span>
                      <small>Coll: {b.collectionDate}</small>
                    </div>
                  </td>
                  <td>
                    {b.usageStartDate} → {b.usageEndDate}
                  </td>
                  <td>{b.actualReturnedDate || b.returnDate}</td>
                  <td>
                    <span className={`eqp-status-badge ${bookingBadgeClass(b.status)}`}>
                      {b.status}
                    </span>
                  </td>
                  <td>
                    {canManageOperations &&
                      b.status !== "Returned" &&
                      b.status !== "Cancelled" && (
                        <div className="eqp-actions">
                          {b.status === "Booked" && (
                            <button
                              type="button"
                              className="secondary-button eqp-compact-btn"
                              onClick={() => updateBookingStatus(b.id, "Collected")}
                            >
                              Collect
                            </button>
                          )}
                          {(b.status === "Booked" || b.status === "Collected") && (
                            <button
                              type="button"
                              className="secondary-button eqp-compact-btn"
                              onClick={() => updateBookingStatus(b.id, "In Use")}
                            >
                              In Use
                            </button>
                          )}
                          <button
                            type="button"
                            className="primary-button eqp-compact-btn"
                            onClick={() => updateBookingStatus(b.id, "Returned")}
                          >
                            Return
                          </button>
                          <button
                            type="button"
                            className="icon-button danger-text"
                            onClick={() => updateBookingStatus(b.id, "Cancelled")}
                            title="Cancel booking"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="eqp-empty-mini">
              <CalendarClock size={16} /> No bookings match your filters.
            </div>
          )}
        </div>
      </div>

      {showCreate && (
        <CreateBookingModal projects={projects} onClose={() => setShowCreate(false)} />
      )}
    </div>
  );
}
