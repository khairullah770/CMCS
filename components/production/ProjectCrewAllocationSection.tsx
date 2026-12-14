"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Plus,
  Search,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Project } from "../../lib/types";
import { useCrewWorkspace } from "../../lib/context/CrewContext";
import {
  AllocationConflict,
  CrewAllocationStatus,
  CrewCurrency,
  CrewMilestoneItem,
  CrewPaymentModel,
  ProjectCrewAllocation,
} from "../../lib/crew-types";
import {
  calculateAllocationFee,
  checkCrewAllocationConflicts,
  formatCrewMoney,
  inclusiveDaysBetween,
  isAllocationEligibleForFinance,
} from "../../lib/crew-logic";

const paymentModels: CrewPaymentModel[] = [
  "Daily Rate",
  "Fixed Project Fee",
  "Hourly Rate",
  "Milestone-based",
];

const allocationStatuses: CrewAllocationStatus[] = [
  "Assigned",
  "In Progress",
  "Completed",
  "Cancelled",
];

function CrewAllocationModal({
  projects,
  fixedProject,
  editing,
  onClose,
}: {
  projects: Project[];
  fixedProject?: Project;
  editing?: ProjectCrewAllocation;
  onClose: () => void;
}) {
  const { staff, allocations, checkAllocationConflict, createAllocation, updateAllocation } =
    useCrewWorkspace();

  const initialProject =
    fixedProject ??
    projects.find((p) => p.id === editing?.projectId) ??
    projects[0];

  const [staffId, setStaffId] = useState<string>(
    editing?.staffId ??
      staff.find((s) => s.recordStatus === "Active" && s.availabilityStatus === "Available")
        ?.id ??
      staff[0]?.id ??
      "",
  );
  const [projectId, setProjectId] = useState<string>(initialProject?.id ?? "");
  const [responsibility, setResponsibility] = useState<string>(editing?.responsibility ?? "");
  const [startDate, setStartDate] = useState<string>(
    editing?.startDate ?? initialProject?.start ?? new Date().toISOString().slice(0, 10),
  );
  const [endDate, setEndDate] = useState<string>(
    editing?.endDate ?? initialProject?.end ?? new Date().toISOString().slice(0, 10),
  );
  const [paymentModel, setPaymentModel] = useState<CrewPaymentModel>(
    editing?.paymentModel ?? "Daily Rate",
  );
  const [currency, setCurrency] = useState<CrewCurrency>(editing?.currency ?? "AFN");
  const [units, setUnits] = useState<number>(
    editing?.units ??
      inclusiveDaysBetween(
        editing?.startDate ?? initialProject?.start ?? new Date().toISOString().slice(0, 10),
        editing?.endDate ?? initialProject?.end ?? new Date().toISOString().slice(0, 10),
      ),
  );
  const [agreedRate, setAgreedRate] = useState<number>(editing?.agreedRate ?? 5000);
  const [milestones, setMilestones] = useState<CrewMilestoneItem[]>(
    editing?.milestones?.length
      ? editing.milestones
      : [
          { id: "ms-1", title: "Phase 1 Delivery", amount: 10000 },
          { id: "ms-2", title: "Final Sign-off", amount: 10000 },
        ],
  );
  const [allocationStatus, setAllocationStatus] = useState<CrewAllocationStatus>(
    editing?.allocationStatus ?? "Assigned",
  );
  const [notes, setNotes] = useState<string>(editing?.notes ?? "");
  const [error, setError] = useState<string>("");
  const [saving, setSaving] = useState<boolean>(false);
  const [serverConflict, setServerConflict] = useState<{
    eligible: boolean;
    blockingReason: string | null;
    conflicts: AllocationConflict[];
  } | null>(null);

  const selectedStaff = useMemo(
    () => staff.find((s) => s.id === staffId),
    [staff, staffId],
  );
  const selectedProject = useMemo(
    () => projects.find((p) => p.id === projectId) ?? fixedProject,
    [fixedProject, projectId, projects],
  );

  // Auto-sync suggested days when Daily Rate dates change during creation
  const handleDateChange = (nextStart: string, nextEnd: string) => {
    setStartDate(nextStart);
    setEndDate(nextEnd);
    if (!editing && paymentModel === "Daily Rate" && nextStart && nextEnd && nextEnd >= nextStart) {
      setUnits(inclusiveDaysBetween(nextStart, nextEnd));
    }
  };

  const clientConflictCheck = useMemo(
    () =>
      checkCrewAllocationConflicts({
        staff: selectedStaff,
        allocations,
        staffId,
        startDate,
        endDate,
        excludeAllocationId: editing?.id,
      }),
    [allocations, editing?.id, endDate, selectedStaff, staffId, startDate],
  );

  useEffect(() => {
    let active = true;
    if (!staffId || !startDate || !endDate || endDate < startDate) {
      setServerConflict(null);
      return;
    }
    if (allocationStatus === "Completed" || allocationStatus === "Cancelled") {
      setServerConflict(null);
      return;
    }
    checkAllocationConflict({
      staffId,
      startDate,
      endDate,
      excludeAllocationId: editing?.id,
    }).then((res) => {
      if (active) setServerConflict(res);
    });
    return () => {
      active = false;
    };
  }, [
    allocationStatus,
    checkAllocationConflict,
    editing?.id,
    endDate,
    staffId,
    startDate,
  ]);

  const activeConflict =
    allocationStatus === "Completed" || allocationStatus === "Cancelled"
      ? { eligible: true, blockingReason: null, conflicts: [] }
      : serverConflict ?? clientConflictCheck;

  const feeSummary = useMemo(
    () =>
      calculateAllocationFee({
        paymentModel,
        units,
        agreedRate,
        milestones: paymentModel === "Milestone-based" ? milestones : undefined,
      }),
    [agreedRate, milestones, paymentModel, units],
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    if (!staffId || !selectedProject) {
      setError("Please select both a staff member and a project.");
      return;
    }
    if (!responsibility.trim()) {
      setError("Please specify the project-specific responsibility.");
      return;
    }
    if (!activeConflict.eligible) {
      setError(activeConflict.blockingReason || "Staff allocation conflict detected.");
      return;
    }

    setSaving(true);
    const res = editing
      ? await updateAllocation(editing.id, {
          responsibility: responsibility.trim(),
          startDate,
          endDate,
          paymentModel,
          currency,
          units: feeSummary.units,
          agreedRate: feeSummary.agreedRate,
          milestones: paymentModel === "Milestone-based" ? milestones : [],
          allocationStatus,
          projectStatus: selectedProject.status,
          notes: notes.trim(),
        })
      : await createAllocation({
          staffId,
          projectId: selectedProject.id,
          projectName: selectedProject.name,
          projectStatus: selectedProject.status,
          responsibility: responsibility.trim(),
          startDate,
          endDate,
          paymentModel,
          currency,
          units: feeSummary.units,
          agreedRate: feeSummary.agreedRate,
          milestones: paymentModel === "Milestone-based" ? milestones : [],
          allocationStatus,
          notes: notes.trim(),
        });
    setSaving(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }
    onClose();
  };

  return (
    <div className="modal-backdrop crew-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal staff-modal crew-unified-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="crew-modal-title-group">
            <span className="eyebrow">
              {editing
                ? `UPDATE ALLOCATION · ${editing.allocationCode}`
                : "PRODUCTION / CREW ALLOCATION"}
            </span>
            <h2>{editing ? `Edit Allocation (${editing.staffName})` : "Allocate Crew to Project"}</h2>
          </div>
          <button
            type="button"
            className="icon-button crew-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="staff-modal-form">
          <div className="crew-modal-body">
          {error && <div className="crew-form-alert is-error">{error}</div>}

          {!activeConflict.eligible && activeConflict.blockingReason && (
            <div className="crew-form-alert is-warning">
              <AlertTriangle size={16} />
              <div>
                <strong>Availability / Schedule Conflict</strong>
                <p>{activeConflict.blockingReason}</p>
              </div>
            </div>
          )}

          <div className="staff-form-grid two">
            <label>
              Staff Member (Freelancer / External Crew) *
              <select
                value={staffId}
                disabled={Boolean(editing)}
                onChange={(e) => setStaffId(e.target.value)}
              >
                {staff.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.staffCode} · {member.fullName} — {member.staffType} —{" "}
                    {member.designation} (
                    {member.recordStatus !== "Active"
                      ? "Inactive"
                      : member.availabilityStatus}
                    )
                  </option>
                ))}
              </select>
            </label>

            <label>
              Project *
              <select
                value={projectId}
                disabled={Boolean(fixedProject || editing)}
                onChange={(e) => {
                  const next = projects.find((p) => p.id === e.target.value);
                  setProjectId(e.target.value);
                  if (next && !editing) {
                    handleDateChange(next.start, next.end);
                  }
                }}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id} · {p.name} ({p.status})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="staff-form-grid two">
            <label>
              Project-Specific Responsibility *
              <input
                required
                value={responsibility}
                onChange={(e) => setResponsibility(e.target.value)}
                placeholder="e.g. Lead Documentary Cameraman, Location Audio Mixer"
              />
            </label>
            <label>
              Allocation Status
              <select
                value={allocationStatus}
                onChange={(e) => setAllocationStatus(e.target.value as CrewAllocationStatus)}
              >
                {allocationStatuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="staff-form-grid">
            <label>
              Start Date *
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => handleDateChange(e.target.value, endDate)}
              />
            </label>
            <label>
              End Date *
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => handleDateChange(startDate, e.target.value)}
              />
            </label>
            <label>
              Payment Model *
              <select
                value={paymentModel}
                onChange={(e) => {
                  const nextModel = e.target.value as CrewPaymentModel;
                  setPaymentModel(nextModel);
                  if (nextModel === "Daily Rate") {
                    setUnits(inclusiveDaysBetween(startDate, endDate));
                  } else if (nextModel === "Fixed Project Fee") {
                    setUnits(1);
                  }
                }}
              >
                {paymentModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CrewCurrency)}
              >
                <option value="AFN">AFN</option>
                <option value="USD">USD</option>
              </select>
            </label>

            {paymentModel !== "Milestone-based" && (
              <>
                {paymentModel !== "Fixed Project Fee" && (
                  <label>
                    {paymentModel === "Daily Rate" ? "Duration (Days)" : "Estimated Hours"}
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={units}
                      onChange={(e) => setUnits(Number(e.target.value) || 1)}
                    />
                  </label>
                )}
                <label>
                  {paymentModel === "Fixed Project Fee"
                    ? `Fixed Agreed Fee (${currency})`
                    : paymentModel === "Daily Rate"
                      ? `Daily Rate (${currency})`
                      : `Hourly Rate (${currency})`}
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={agreedRate}
                    onChange={(e) => setAgreedRate(Number(e.target.value) || 0)}
                  />
                </label>
              </>
            )}
          </div>

          {paymentModel === "Milestone-based" && (
            <div className="crew-portfolio-editor">
              <div className="crew-detail-heading">
                <strong>Milestones Breakdown ({milestones.length})</strong>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() =>
                    setMilestones((prev) => [
                      ...prev,
                      {
                        id: `ms-${Date.now()}`,
                        title: `Milestone ${prev.length + 1}`,
                        amount: 5000,
                      },
                    ])
                  }
                >
                  <Plus size={14} /> Add Milestone
                </button>
              </div>
              <div className="crew-milestone-list">
                {milestones.map((ms, idx) => (
                  <div key={ms.id} className="crew-milestone-row">
                    <input
                      value={ms.title}
                      onChange={(e) =>
                        setMilestones((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, title: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Milestone deliverable"
                    />
                    <input
                      type="number"
                      min={0}
                      value={ms.amount}
                      onChange={(e) =>
                        setMilestones((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, amount: Number(e.target.value) || 0 } : item,
                          ),
                        )
                      }
                    />
                    {milestones.length > 1 && (
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() =>
                          setMilestones((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove milestone"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="crew-fee-preview-strip">
            <div>
              <small>Project Agreement Summary</small>
              <strong>
                {selectedStaff?.fullName || "Selected Crew"} — {selectedStaff?.staffType || ""} —{" "}
                {selectedStaff?.designation || ""}
              </strong>
            </div>
            <div className="crew-fee-preview-math">
              <span>
                {paymentModel === "Fixed Project Fee"
                  ? "Fixed Project Agreement"
                  : paymentModel === "Milestone-based"
                    ? `${feeSummary.units} Milestones`
                    : `${feeSummary.units} ${
                        paymentModel === "Daily Rate" ? "days" : "hrs"
                      } × ${formatCrewMoney(feeSummary.agreedRate, currency)}`}
              </span>
              <b>
                Estimated Total Fee: {formatCrewMoney(feeSummary.estimatedTotalFee, currency)}
              </b>
            </div>
          </div>

          <label>
            Project Agreement Notes (kept separate from permanent staff profile)
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Scope notes, equipment provided, location allowances..."
            />
          </label>
          </div>

          <div className="modal-actions">
            <button type="button" className="button button-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="button button-primary"
              disabled={saving || !activeConflict.eligible}
            >
              {saving ? "Saving..." : editing ? "Update Allocation" : "Confirm Allocation"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ProjectCrewAllocationSection({
  projects,
  fixedProject,
  compact = false,
}: {
  projects: Project[];
  fixedProject?: Project;
  compact?: boolean;
}) {
  const { allocations, staff, canAllocateCrew, updateAllocation } = useCrewWorkspace();
  const [search, setSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState<string>(fixedProject?.id ?? "All");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [modalState, setModalState] = useState<"new" | ProjectCrewAllocation | null>(null);

  const scopedAllocations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allocations.filter((a) => {
      if (fixedProject && a.projectId !== fixedProject.id) return false;
      if (!fixedProject && projectFilter !== "All" && a.projectId !== projectFilter) return false;
      if (statusFilter !== "All" && a.allocationStatus !== statusFilter) return false;
      if (
        q &&
        !`${a.allocationCode} ${a.staffName} ${a.staffCode} ${a.staffDesignation} ${a.projectName} ${a.responsibility}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allocations, fixedProject, projectFilter, search, statusFilter]);

  const stats = useMemo(() => {
    const list = fixedProject
      ? allocations.filter((a) => a.projectId === fixedProject.id)
      : allocations;
    const active = list.filter(
      (a) => a.allocationStatus === "Assigned" || a.allocationStatus === "In Progress",
    ).length;
    const eligible = list.filter((a) => isAllocationEligibleForFinance(a)).length;
    const afnTotal = list
      .filter((a) => a.currency === "AFN" && a.allocationStatus !== "Cancelled")
      .reduce((sum, a) => sum + a.estimatedTotalFee, 0);
    const usdTotal = list
      .filter((a) => a.currency === "USD" && a.allocationStatus !== "Cancelled")
      .reduce((sum, a) => sum + a.estimatedTotalFee, 0);
    const availablePool = staff.filter(
      (s) => s.recordStatus === "Active" && s.availabilityStatus === "Available",
    ).length;
    return { total: list.length, active, eligible, afnTotal, usdTotal, availablePool };
  }, [allocations, fixedProject, staff]);

  return (
    <section className={`crew-allocation-section ${compact ? "is-compact" : ""}`}>
      {!compact && (
        <>
          <div className="resource-subview-bar">
            <div>
              <h2>Project Crew Allocation</h2>
              <p>
                Assign Freelancers and External Crew from the unified directory with per-project agreed rates, date-conflict prevention, and Finance completion eligibility.
              </p>
            </div>
            {canAllocateCrew && (
              <button
                type="button"
                className="button button-primary"
                onClick={() => setModalState("new")}
              >
                <Plus size={16} /> Allocate Crew Member
              </button>
            )}
          </div>

          <div className="eqp-kpi-grid">
            <div className="panel eqp-kpi-card">
              <div className="eqp-kpi-head">
                <span className="eqp-kpi-label">Total Project Assignments</span>
                <span className="eqp-kpi-icon eqp-icon-blue">
                  <Users size={15} />
                </span>
              </div>
              <div className="eqp-kpi-value">{stats.total}</div>
              <div className="eqp-kpi-sub">{stats.active} active / upcoming deployments</div>
            </div>
            <div className="panel eqp-kpi-card">
              <div className="eqp-kpi-head">
                <span className="eqp-kpi-label">Finance-Eligible Completed</span>
                <span className="eqp-kpi-icon eqp-icon-green">
                  <CheckCircle2 size={15} />
                </span>
              </div>
              <div className="eqp-kpi-value">{stats.eligible}</div>
              <div className="eqp-kpi-sub">Ready for invoice / voucher processing</div>
            </div>
            <div className="panel eqp-kpi-card">
              <div className="eqp-kpi-head">
                <span className="eqp-kpi-label">Committed Crew Fees</span>
                <span className="eqp-kpi-icon eqp-icon-blue">
                  <Briefcase size={15} />
                </span>
              </div>
              <div className="eqp-kpi-value">{formatCrewMoney(stats.afnTotal, "AFN")}</div>
              <div className="eqp-kpi-sub">
                {stats.usdTotal > 0
                  ? `+ ${formatCrewMoney(stats.usdTotal, "USD")} USD agreements`
                  : "Per-project independent agreements"}
              </div>
            </div>
            <div className="panel eqp-kpi-card">
              <div className="eqp-kpi-head">
                <span className="eqp-kpi-label">Available Crew Pool</span>
                <span className="eqp-kpi-icon eqp-icon-slate">
                  <UserCheck size={15} />
                </span>
              </div>
              <div className="eqp-kpi-value">{stats.availablePool}</div>
              <div className="eqp-kpi-sub">Active & available in Staff Directory</div>
            </div>
          </div>

          <div className="crew-toolbar panel">
            <label className="inline-search">
              <Search size={14} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search crew name, code, project or responsibility..."
              />
            </label>
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              aria-label="Filter by project"
            >
              <option value="All">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} · {p.name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by allocation status"
            >
              <option value="All">All Statuses</option>
              {allocationStatuses.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </>
      )}

      {compact && (
        <div className="project-detail-card-heading">
          <div>
            <span className="eyebrow">FREELANCERS & EXTERNAL CREW</span>
            <h2>Project Crew Allocation ({scopedAllocations.length})</h2>
          </div>
          {canAllocateCrew && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setModalState("new")}
            >
              <Plus size={14} /> Allocate Crew
            </button>
          )}
        </div>
      )}

      <div className={compact ? "" : "panel"}>
        {scopedAllocations.length > 0 ? (
          <div className="crew-history-table-wrap">
            <table className="crew-history-table">
              <thead>
                <tr>
                  <th>Staff Member</th>
                  <th>{fixedProject ? "Responsibility" : "Project & Responsibility"}</th>
                  <th>Schedule</th>
                  <th>Agreement &amp; Fee</th>
                  <th>Status</th>
                  {canAllocateCrew && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {scopedAllocations.map((alloc) => (
                  <tr key={alloc.id}>
                    <td>
                      <div className="crew-table-code-line">
                        <span className="crew-history-code">{alloc.allocationCode}</span>
                        <strong>{alloc.staffName}</strong>
                      </div>
                      <small>
                        {alloc.staffCode} · {alloc.staffType} · {alloc.staffDesignation}
                      </small>
                    </td>
                    <td>
                      {!fixedProject && (
                        <>
                          <strong>{alloc.projectName}</strong>
                          <small className="mono-cell">{alloc.projectId}</small>
                        </>
                      )}
                      <div className={fixedProject ? "crew-table-resp is-primary" : "crew-table-resp"}>
                        {alloc.responsibility}
                      </div>
                    </td>
                    <td className="mono-cell">
                      {alloc.startDate}
                      <small>→ {alloc.endDate}</small>
                    </td>
                    <td>
                      <strong className="mono-cell">
                        {formatCrewMoney(alloc.estimatedTotalFee, alloc.currency)}
                      </strong>
                      <small>
                        {alloc.paymentModel} · {alloc.units} ×{" "}
                        {formatCrewMoney(alloc.agreedRate, alloc.currency)}
                      </small>
                    </td>
                    <td>
                      <span
                        className={`crew-pill is-${alloc.allocationStatus.toLowerCase().replace(/\s+/g, "-")}`}
                      >
                        {alloc.allocationStatus}
                      </span>
                      {isAllocationEligibleForFinance(alloc) && (
                        <small className="crew-eligible-tag">Finance Eligible</small>
                      )}
                    </td>
                    {canAllocateCrew && (
                      <td>
                        <div className="crew-row-actions">
                          <button
                            type="button"
                            className="button button-secondary crew-mini-btn"
                            onClick={() => setModalState(alloc)}
                          >
                            <Edit3 size={12} /> Edit
                          </button>
                          {alloc.allocationStatus !== "Completed" &&
                            alloc.allocationStatus !== "Cancelled" && (
                              <button
                                type="button"
                                className="button button-secondary crew-mini-btn"
                                title="Mark Completed"
                                onClick={() =>
                                  updateAllocation(alloc.id, { allocationStatus: "Completed" })
                                }
                              >
                                <CheckCircle2 size={12} /> Complete
                              </button>
                            )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <CalendarClock size={26} />
            <h3>No crew allocations yet</h3>
            <p>
              Select active Freelancers or External Crew from the Staff Directory to assign project responsibilities and rates.
            </p>
          </div>
        )}
      </div>

      {modalState && (
        <CrewAllocationModal
          projects={projects}
          fixedProject={fixedProject}
          editing={modalState === "new" ? undefined : modalState}
          onClose={() => setModalState(null)}
        />
      )}
    </section>
  );
}
