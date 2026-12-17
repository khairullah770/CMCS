"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  ArrowLeft,
  Building2,
  CalendarDays,
  CheckCircle2,
  DollarSign,
  Edit3,
  FileText,
  FolderOpen,
  Info,
  Mail,
  MapPin,
  Package,
  Phone,
  Plus,
  ReceiptText,
  Users,
  X,
} from "lucide-react";
import {
  Approval,
  Invoice,
  Project,
  ProjectApprovalStatus,
  ProjectProgressStatus,
  Quotation,
} from "../../lib/types";
import {
  ProjectActivityRecord,
  ProjectCurrency,
  ProjectDocumentRecord,
  ProjectResourceAllocation,
} from "../../lib/project-types";
import {
  calculateProjectFinancials,
  calculateRestPeriodBreakdown,
  computeFlexibleCostSubtotal,
  normalizeFlexibleCostItems,
} from "../../lib/project-logic";
import { formatDate } from "../../lib/dummy-data/mock-data";
import { CeoApproval } from "../ceo/CeoApproval";
import { ProjectCrewAllocationSection } from "../production/ProjectCrewAllocationSection";

type DetailTab =
  | "Overview"
  | "Resources & Schedule"
  | "Financials"
  | "Quotations"
  | "Documents"
  | "Activity";

const DETAIL_TABS: DetailTab[] = [
  "Overview",
  "Resources & Schedule",
  "Financials",
  "Quotations",
  "Documents",
  "Activity",
];

const getApprovalStatus = (project: Project): ProjectApprovalStatus =>
  project.approvalStatus ??
  (project.status === "Rejected" ? "Rejected" : "Approved");

const getProgressStatus = (project: Project) =>
  getApprovalStatus(project) === "Approved"
    ? project.progressStatus ?? project.status
    : "Not started";

function formatCurr(amount: number, currency: ProjectCurrency = "USD"): string {
  const num = Number.isFinite(amount) ? amount : 0;
  if (currency === "AFN") {
    return `AFN ${Math.round(num).toLocaleString("en-US")}`;
  }
  return `$${num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function InfoCard({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="project-info-card">
      <span>{label}</span>
      <strong className="tabular-nums">{value || "—"}</strong>
    </div>
  );
}

export function ProjectDetailModal({
  selected,
  allocations = [],
  documents = [],
  activityLogs = [],
  isCeo,
  isFinance,
  isHoo = false,
  quotation,
  invoice,
  approval,
  onClose,
  onEditProject,
  onQuotationAction,
  onInvoiceAction,
  onResubmit,
  onApprovalSubmit,
  onUpdateExecution,
  onAddDocument,
}: {
  selected: Project;
  allocations?: ProjectResourceAllocation[];
  documents?: ProjectDocumentRecord[];
  activityLogs?: ProjectActivityRecord[];
  isCeo: boolean;
  isFinance?: boolean;
  isHoo?: boolean;
  quotation?: Quotation;
  invoice?: Invoice;
  approval?: { status: Approval; comment: string };
  onClose: () => void;
  onEditProject?: (project: Project) => void;
  onQuotationAction?: () => void;
  onInvoiceAction?: () => void;
  onResubmit?: () => void;
  onApprovalSubmit: (project: Project, status: Approval, comment: string) => void;
  onUpdateExecution?: (
    projectId: string,
    status: ProjectProgressStatus,
    progress: number,
  ) => Promise<void>;
  onAddDocument?: (
    projectId: string,
    doc: { title: string; documentType: string; fileRef: string },
  ) => Promise<boolean>;
}) {
  const [activeTab, setActiveTab] = useState<DetailTab>("Overview");
  const [execStatus, setExecStatus] = useState<ProjectProgressStatus>(
    selected.progressStatus ??
      (selected.status === "Rejected" ? "Upcoming" : selected.status) ??
      "Upcoming",
  );
  const [execProgress, setExecProgress] = useState<number>(selected.progress ?? 0);
  const [savingExec, setSavingExec] = useState(false);

  const [docForm, setDocForm] = useState({
    title: "",
    documentType: "Project Brief",
    fileRef: "",
  });
  const [savingDoc, setSavingDoc] = useState(false);

  const projectApproval = getApprovalStatus(selected);
  const progress = getProgressStatus(selected);
  const currency: ProjectCurrency = selected.currency ?? "USD";
  const exchangeRate = selected.exchangeRate ?? 70;

  const projectAllocations = useMemo(
    () => allocations.filter((a) => a.projectId === selected.id),
    [allocations, selected.id],
  );
  const projectDocuments = useMemo(
    () => documents.filter((d) => d.projectId === selected.id),
    [documents, selected.id],
  );
  const projectActivity = useMemo(
    () => activityLogs.filter((a) => a.projectId === selected.id),
    [activityLogs, selected.id],
  );

  const financialSummary = useMemo(() => {
    if (projectAllocations.length > 0) {
      return calculateProjectFinancials({
        allocations: projectAllocations,
        currency,
        exchangeRate,
        discountPercent: selected.discountPercent ?? 0,
        additionalFees: selected.additionalFees ?? 0,
        taxPercent: selected.taxPercent ?? 0,
        additionalCopyrightsCost: selected.additionalCopyrightsCost ?? 0,
        additionalCopyrightsSelling: selected.additionalCopyrightsSelling ?? 0,
        additionalSuppliesCost: selected.additionalSuppliesCost ?? 0,
        additionalSuppliesSelling: selected.additionalSuppliesSelling ?? 0,
        restPeriod: {
          restDays: selected.restDays ?? 0,
          internalEquipmentRestPercent: selected.internalEquipmentRestPercent ?? 0,
          externalEquipmentRestPercent: selected.externalEquipmentRestPercent ?? 0,
          internalEmployeesRestPercent: selected.internalEmployeesRestPercent ?? 0,
          externalStaffRestPercent: selected.externalStaffRestPercent ?? 0,
        },
        logisticsCosts: selected.logisticsCosts ?? [],
        additionalCosts: selected.additionalCosts ?? [],
      });
    }
    const totalCost = selected.resourceCosts ?? selected.budget ?? 0;
    const sellingAmount = selected.sellingAmount ?? selected.budget ?? 0;
    const discount = selected.discount ?? 0;
    const tax = selected.tax ?? 0;
    const fees = selected.additionalFees ?? 0;
    const totalWithFees = Math.max(0, sellingAmount - discount + fees);
    const existingSectionsTotal = totalWithFees + tax;
    const logisticsCosts = normalizeFlexibleCostItems(selected.logisticsCosts);
    const logisticsCostSubtotal = computeFlexibleCostSubtotal(logisticsCosts);
    const additionalCosts = normalizeFlexibleCostItems(selected.additionalCosts);
    const additionalCostSubtotal = computeFlexibleCostSubtotal(additionalCosts);
    const estimatedProfit = totalWithFees - totalCost;
    const emptyRestPeriod = calculateRestPeriodBreakdown({
      allocations: [],
      currency,
      exchangeRate,
      restDays: selected.restDays ?? 0,
      internalEquipmentRestPercent: selected.internalEquipmentRestPercent ?? 0,
      externalEquipmentRestPercent: selected.externalEquipmentRestPercent ?? 0,
      internalEmployeesRestPercent: selected.internalEmployeesRestPercent ?? 0,
      externalStaffRestPercent: selected.externalStaffRestPercent ?? 0,
    });
    return {
      currency,
      exchangeRate,
      staffCost: 0,
      equipmentCost: 0,
      servicesCost: 0,
      copyrightsCost: selected.additionalCopyrightsCost ?? 0,
      suppliesCost: selected.additionalSuppliesCost ?? 0,
      totalCost,
      originalStaffSelling: 0,
      originalEquipmentSelling: 0,
      staffRestDeduction: 0,
      equipmentRestDeduction: 0,
      staffSelling: 0,
      equipmentSelling: 0,
      servicesSelling: 0,
      copyrightsSelling: selected.additionalCopyrightsSelling ?? 0,
      suppliesSelling: selected.additionalSuppliesSelling ?? 0,
      originalResourceSelling: selected.originalResourceSellingAmount ?? 0,
      restDeductionAmount: selected.restDeductionAmount ?? 0,
      netResourceSelling: selected.netResourceSellingAmount ?? 0,
      restDays: selected.restDays ?? 0,
      restPeriod: emptyRestPeriod,
      originalGrossSelling: sellingAmount + (selected.restDeductionAmount ?? 0),
      grossSelling: sellingAmount,
      discountPercent: selected.discountPercent ?? 0,
      discountAmount: discount,
      subtotalWithoutFees: Math.max(0, sellingAmount - discount),
      additionalFees: fees,
      totalWithFees,
      taxPercent: selected.taxPercent ?? 0,
      taxAmount: tax,
      existingSectionsTotal,
      logisticsCosts,
      logisticsCostSubtotal,
      additionalCosts,
      additionalCostSubtotal,
      quotedTotal: existingSectionsTotal + logisticsCostSubtotal + additionalCostSubtotal,
      estimatedProfit,
      profitMarginPercent:
        totalWithFees > 0 ? Math.round((estimatedProfit / totalWithFees) * 1000) / 10 : 0,
    };
  }, [currency, exchangeRate, projectAllocations, selected]);

  const scheduleBounds = useMemo(() => {
    const startTs = Date.parse(`${selected.start}T00:00:00Z`);
    const endTs = Date.parse(`${selected.end}T00:00:00Z`);
    const totalDays =
      Number.isNaN(startTs) || Number.isNaN(endTs)
        ? 1
        : Math.max(1, Math.round((endTs - startTs) / 86400000) + 1);
    return { startTs, totalDays };
  }, [selected.end, selected.start]);

  const isPendingCeoApproval =
    isCeo &&
    (approval?.status === "Pending approval" || projectApproval === "Under Review");

  async function handleSaveExecution(e: React.FormEvent) {
    e.preventDefault();
    if (!onUpdateExecution) return;
    setSavingExec(true);
    try {
      await onUpdateExecution(selected.id, execStatus, execProgress);
    } finally {
      setSavingExec(false);
    }
  }

  async function handleCreateDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!onAddDocument || !docForm.title.trim() || !docForm.fileRef.trim()) return;
    setSavingDoc(true);
    try {
      const ok = await onAddDocument(selected.id, {
        title: docForm.title.trim(),
        documentType: docForm.documentType,
        fileRef: docForm.fileRef.trim(),
      });
      if (ok) {
        setDocForm({ title: "", documentType: "Project Brief", fileRef: "" });
      }
    } finally {
      setSavingDoc(false);
    }
  }

  return (
    <div className="project-detail-backdrop" role="presentation">
      <section className="project-detail-screen pw-detail-screen" aria-label="Project details">
        <header className="project-detail-header">
          <button className="button button-secondary" onClick={onClose}>
            <ArrowLeft size={15} /> Back to projects
          </button>
          <div className="pw-detail-header-right">
            {onEditProject && !isCeo && !isFinance && (
              <button
                type="button"
                className="button button-primary"
                onClick={() => onEditProject(selected)}
              >
                <Edit3 size={14} /> Open in Workspace
              </button>
            )}
            <button className="icon-button" onClick={onClose} aria-label="Close project details">
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="project-detail-title">
          <div>
            <span className="eyebrow">PROJECT WORKSPACE / {selected.id}</span>
            <h1>{selected.name}</h1>
            <p>
              {selected.client} · {selected.category ?? selected.department} · Created{" "}
              {formatDate(selected.createdAt ?? selected.start)}
            </p>
          </div>
          <div className="project-detail-statuses">
            <span
              className={`status-pill project-approval-${projectApproval
                .toLowerCase()
                .replaceAll(" ", "-")}`}
            >
              {projectApproval}
            </span>
            <span className={`status-pill ${progress.toLowerCase().replaceAll(" ", "-")}`}>
              {progress}
            </span>
          </div>
        </div>

        {/* Six-Tab Workspace Navigation */}
        <nav className="pw-detail-tabs" role="tablist" aria-label="Project detail sections">
          {DETAIL_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              className={activeTab === tab ? "active" : ""}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
              {tab === "Resources & Schedule" && projectAllocations.length > 0 && (
                <small className="tabular-nums">{projectAllocations.length}</small>
              )}
              {tab === "Documents" && projectDocuments.length > 0 && (
                <small className="tabular-nums">{projectDocuments.length}</small>
              )}
              {tab === "Activity" && projectActivity.length > 0 && (
                <small className="tabular-nums">{projectActivity.length}</small>
              )}
            </button>
          ))}
        </nav>

        {/* TAB 1: OVERVIEW */}
        {activeTab === "Overview" && (
          <div className="pw-detail-body">
            {projectApproval === "Changes Requested" && (
              <div className="project-revision-panel">
                <div>
                  <strong>Changes requested</strong>
                  <p>Update the requested information in the Project Workspace and resubmit.</p>
                  {(selected.revisionComments ?? []).map((comment) => (
                    <blockquote key={comment}>{comment}</blockquote>
                  ))}
                  {approval?.comment && <blockquote>{approval.comment}</blockquote>}
                </div>
                <div className="pw-rev-actions">
                  {isHoo && onEditProject && (
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => onEditProject(selected)}
                    >
                      <Edit3 size={14} /> Edit project
                    </button>
                  )}
                  {isHoo && onResubmit && (
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={onResubmit}
                    >
                      <CheckCircle2 size={14} /> Resubmit for approval
                    </button>
                  )}
                </div>
              </div>
            )}

            {isPendingCeoApproval && (
              <CeoApproval
                project={selected}
                approval={approval ?? { status: "Pending approval", comment: "" }}
                onSubmit={onApprovalSubmit}
              />
            )}

            <div className="project-detail-grid">
              <section className="project-detail-card project-detail-wide">
                <div className="project-detail-card-heading">
                  <div>
                    <span className="eyebrow">PROJECT BRIEF</span>
                    <h2>Project information</h2>
                  </div>
                  <CalendarDays size={18} />
                </div>
                <div className="project-info-grid">
                  <InfoCard label="Project ID" value={selected.id} />
                  <InfoCard label="Category" value={selected.category ?? selected.department} />
                  <InfoCard label="Production manager" value={selected.owner} />
                  <InfoCard
                    label="Schedule"
                    value={`${formatDate(selected.start)} – ${formatDate(selected.end)}`}
                  />
                  <InfoCard label="Currency & Rate" value={`${currency} (1 USD = ${exchangeRate} AFN)`} />
                  <InfoCard label="Quoted Total" value={formatCurr(financialSummary.quotedTotal, currency)} />
                  <InfoCard label="Location" value={`${selected.city || "Kabul"}, ${selected.country || "Afghanistan"}`} />
                  <InfoCard label="Version / Validity" value={`${selected.version || "V1"} · ${selected.validity || "One Month"}`} />
                </div>
                <div className="project-description">
                  <span>Scope &amp; description</span>
                  <p>{selected.description || "No project description has been added."}</p>
                </div>
                {selected.specialInstructions && (
                  <div className="project-description">
                    <span>Special instructions</span>
                    <p>{selected.specialInstructions}</p>
                  </div>
                )}
              </section>

              <section className="project-detail-card">
                <div className="project-detail-card-heading">
                  <div>
                    <span className="eyebrow">CRM RECORD</span>
                    <h2>Client contact details</h2>
                  </div>
                  <Building2 size={18} />
                </div>
                <div className="project-detail-list">
                  <InfoCard label="Client Organization" value={selected.client} />
                  <InfoCard label="Contact Person" value={selected.clientContactPerson || "—"} />
                  <InfoCard
                    label="Phone"
                    value={
                      selected.clientPhone ? (
                        <span className="pw-inline-icon">
                          <Phone size={12} /> {selected.clientPhone}
                        </span>
                      ) : (
                        "—"
                      )
                    }
                  />
                  <InfoCard
                    label="Email"
                    value={
                      selected.clientEmail ? (
                        <span className="pw-inline-icon">
                          <Mail size={12} /> {selected.clientEmail}
                        </span>
                      ) : (
                        "—"
                      )
                    }
                  />
                  <InfoCard
                    label="Address"
                    value={
                      selected.clientAddress ? (
                        <span className="pw-inline-icon">
                          <MapPin size={12} /> {selected.clientAddress}
                        </span>
                      ) : (
                        "—"
                      )
                    }
                  />
                </div>
              </section>

              <section className="project-detail-card">
                <div className="project-detail-card-heading">
                  <div>
                    <span className="eyebrow">DELIVERY TRACKING</span>
                    <h2>Execution progress</h2>
                  </div>
                  <CheckCircle2 size={18} />
                </div>
                {projectApproval === "Approved" && onUpdateExecution && !isCeo && !isFinance ? (
                  <form className="pw-exec-form" onSubmit={handleSaveExecution}>
                    <label>
                      Execution Stage
                      <select
                        value={execStatus}
                        onChange={(e) => setExecStatus(e.target.value as ProjectProgressStatus)}
                      >
                        <option value="Upcoming">Upcoming</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </label>
                    <label>
                      Completion Progress ({execProgress}%)
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={execProgress}
                        onChange={(e) => setExecProgress(Number(e.target.value))}
                      />
                    </label>
                    <button
                      type="submit"
                      className="button button-primary"
                      disabled={savingExec}
                    >
                      {savingExec ? "Updating..." : "Update execution stage"}
                    </button>
                  </form>
                ) : (
                  <div className="project-detail-list">
                    <InfoCard label="Approval State" value={projectApproval} />
                    <InfoCard label="Execution Stage" value={progress} />
                    <InfoCard label="Completion" value={`${selected.progress ?? 0}%`} />
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* TAB 2: RESOURCES & SCHEDULE */}
        {activeTab === "Resources & Schedule" && (
          <div className="pw-detail-body">
            <section className="project-detail-card">
              <div className="project-detail-card-heading">
                <div>
                  <span className="eyebrow">RESOURCE ALLOCATIONS</span>
                  <h2>Booked Staff, Equipment &amp; Services</h2>
                </div>
                <Package size={18} />
              </div>

              {projectAllocations.length > 0 ? (
                <>
                  <div className="table-wrap">
                    <table className="pw-alloc-detail-table">
                      <thead>
                        <tr>
                          <th>Resource</th>
                          <th>Source</th>
                          <th>Function</th>
                          <th>Qty</th>
                          <th>Dates</th>
                          <th>Rate &amp; Unit</th>
                          <th>Cost</th>
                          <th>Selling</th>
                          <th>Booking Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {projectAllocations.map((line) => (
                          <tr key={line.id}>
                            <td>
                              <strong>{line.resourceLabel}</strong>
                              <div className="pw-table-sub">{line.allocationCode}</div>
                            </td>
                            <td>
                              {line.resourceType} · {line.resourceSource}
                              {line.supplierName ? ` (${line.supplierName})` : ""}
                            </td>
                            <td>{line.assignedFunction}</td>
                            <td className="tabular-nums">{line.quantity}</td>
                            <td className="tabular-nums">
                              {line.startDateTime.slice(0, 10)} → {line.endDateTime.slice(0, 10)}
                            </td>
                            <td className="tabular-nums">
                              {formatCurr(line.sellingRate, line.originalCurrency)} / {line.unitType}
                            </td>
                            <td className="tabular-nums">
                              {formatCurr(line.totalCost, line.originalCurrency)}
                            </td>
                            <td className="tabular-nums">
                              {formatCurr(line.totalSelling, line.originalCurrency)}
                            </td>
                            <td>
                              <span
                                className={`pw-booking-tag pw-booking-${line.bookingStatus.toLowerCase()}`}
                              >
                                {line.bookingStatus}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Compact Schedule Timeline */}
                  <div className="pw-detail-gantt">
                    <h3>Schedule Timeline ({selected.start} to {selected.end})</h3>
                    {projectAllocations.map((line) => {
                      const s = Date.parse(`${line.startDateTime.slice(0, 10)}T00:00:00Z`);
                      const e = Date.parse(`${line.endDateTime.slice(0, 10)}T00:00:00Z`);
                      const offset = Math.max(0, Math.round((s - scheduleBounds.startTs) / 86400000));
                      const span = Math.max(1, Math.round((e - s) / 86400000) + 1);
                      const left = Math.min(90, (offset / scheduleBounds.totalDays) * 100);
                      const width = Math.max(8, Math.min(100 - left, (span / scheduleBounds.totalDays) * 100));
                      return (
                        <div key={`gantt-${line.id}`} className="pw-gantt-row">
                          <div className="pw-gantt-label-col">
                            <strong>{line.resourceLabel}</strong>
                            <small>{line.resourceType}</small>
                          </div>
                          <div className="pw-gantt-track-col">
                            <div className="pw-gantt-rail">
                              <div
                                className={`pw-gantt-bar pw-bar-${line.resourceType.toLowerCase()}`}
                                style={{ left: `${left}%`, width: `${width}%` }}
                              >
                                <span className="tabular-nums">
                                  {line.startDateTime.slice(5, 10)} → {line.endDateTime.slice(5, 10)}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="project-detail-list">
                  <InfoCard
                    label="Assigned Staff"
                    value={(selected.assignedEmployees ?? []).join(", ") || selected.owner}
                  />
                  <InfoCard
                    label="Allocated Equipment"
                    value={(selected.selectedEquipment ?? []).join(", ") || "None recorded"}
                  />
                  <InfoCard
                    label="Chinar Services"
                    value={(selected.services ?? []).join(", ") || "None recorded"}
                  />
                </div>
              )}
            </section>

            <section className="project-detail-card">
              <ProjectCrewAllocationSection
                projects={[selected]}
                fixedProject={selected}
                compact
              />
            </section>
          </div>
        )}

        {/* TAB 3: FINANCIALS */}
        {activeTab === "Financials" && (
          <div className="pw-detail-body">
            <section className="project-detail-card">
              <div className="project-detail-card-heading">
                <div>
                  <span className="eyebrow">PROJECT FINANCIAL ESTIMATE</span>
                  <h2>Costing, Margin &amp; Quotation Rollup ({currency})</h2>
                </div>
                <DollarSign size={18} />
              </div>
              <div className="project-info-grid">
                <InfoCard
                  label="Total Resource Cost"
                  value={formatCurr(financialSummary.totalCost, currency)}
                />
                <InfoCard
                  label="Original Resource Selling"
                  value={formatCurr(financialSummary.originalResourceSelling, currency)}
                />
                <InfoCard
                  label={
                    financialSummary.restDays > 0
                      ? `Rest Period Deduction (${financialSummary.restDays} ${financialSummary.restDays === 1 ? "Day" : "Days"})`
                      : "Rest Period Deduction"
                  }
                  value={
                    financialSummary.restDeductionAmount > 0
                      ? `-${formatCurr(financialSummary.restDeductionAmount, currency)}`
                      : formatCurr(0, currency)
                  }
                />
                <InfoCard
                  label="Net Resource Selling"
                  value={formatCurr(financialSummary.netResourceSelling, currency)}
                />
                <InfoCard
                  label="Gross Selling (Net of Rest)"
                  value={formatCurr(financialSummary.grossSelling, currency)}
                />
                <InfoCard
                  label={`Discount (${financialSummary.discountPercent}%)`}
                  value={`-${formatCurr(financialSummary.discountAmount, currency)}`}
                />
                <InfoCard
                  label="Additional Fees"
                  value={formatCurr(financialSummary.additionalFees, currency)}
                />
                <InfoCard
                  label={`Tax (${financialSummary.taxPercent}%)`}
                  value={formatCurr(financialSummary.taxAmount, currency)}
                />
                <InfoCard
                  label="Logistics Cost Subtotal"
                  value={formatCurr(financialSummary.logisticsCostSubtotal, currency)}
                />
                <InfoCard
                  label="Additional Cost Subtotal"
                  value={formatCurr(financialSummary.additionalCostSubtotal, currency)}
                />
                <InfoCard
                  label="Grand Total"
                  value={formatCurr(financialSummary.quotedTotal, currency)}
                />
                <InfoCard
                  label={`Estimated Profit (${financialSummary.profitMarginPercent}%)`}
                  value={formatCurr(financialSummary.estimatedProfit, currency)}
                />
                <InfoCard
                  label="Exchange Rate / Terms"
                  value={`1 USD = ${exchangeRate} AFN · ${selected.paymentTerms ?? "30 days"}`}
                />
              </div>

              <div className="pw-fin-table-wrap">
                <table className="pw-fin-table tabular-nums">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Cost ({currency})</th>
                      <th>Selling ({currency})</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Staff</td>
                      <td>{formatCurr(financialSummary.staffCost, currency)}</td>
                      <td>
                        {formatCurr(financialSummary.staffSelling, currency)}
                        {financialSummary.staffRestDeduction > 0 && (
                          <small className="pw-fin-subnote">
                            Orig {formatCurr(financialSummary.originalStaffSelling, currency)} · Rest −
                            {formatCurr(financialSummary.staffRestDeduction, currency)}
                          </small>
                        )}
                      </td>
                    </tr>
                    <tr>
                      <td>Equipment</td>
                      <td>{formatCurr(financialSummary.equipmentCost, currency)}</td>
                      <td>
                        {formatCurr(financialSummary.equipmentSelling, currency)}
                        {financialSummary.equipmentRestDeduction > 0 && (
                          <small className="pw-fin-subnote">
                            Orig {formatCurr(financialSummary.originalEquipmentSelling, currency)} · Rest −
                            {formatCurr(financialSummary.equipmentRestDeduction, currency)}
                          </small>
                        )}
                      </td>
                    </tr>
                    <tr>
                      <td>Services</td>
                      <td>{formatCurr(financialSummary.servicesCost, currency)}</td>
                      <td>{formatCurr(financialSummary.servicesSelling, currency)}</td>
                    </tr>
                    <tr>
                      <td>Copyrights</td>
                      <td>{formatCurr(financialSummary.copyrightsCost, currency)}</td>
                      <td>{formatCurr(financialSummary.copyrightsSelling, currency)}</td>
                    </tr>
                    <tr>
                      <td>Supplies</td>
                      <td>{formatCurr(financialSummary.suppliesCost, currency)}</td>
                      <td>{formatCurr(financialSummary.suppliesSelling, currency)}</td>
                    </tr>
                    {financialSummary.logisticsCosts.map((item) => (
                      <tr key={item.id}>
                        <td>Logistics Cost — {item.name}</td>
                        <td>—</td>
                        <td>{formatCurr(item.cost, currency)}</td>
                      </tr>
                    ))}
                    {financialSummary.additionalCosts.map((item) => (
                      <tr key={item.id}>
                        <td>Additional Cost — {item.name}</td>
                        <td>—</td>
                        <td>{formatCurr(item.cost, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selected.financialNotes && (
                <div className="project-description">
                  <span>Financial Notes</span>
                  <p>{selected.financialNotes}</p>
                </div>
              )}

              <div className="pw-finance-separation-note">
                <Info size={15} />
                <span>
                  Actual payments, external supplier rentals, crew vouchers, expenses, and client
                  invoices are managed solely in the Finance module.
                </span>
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: QUOTATIONS */}
        {activeTab === "Quotations" && (
          <div className="pw-detail-body">
            <section className="project-detail-card">
              <div className="project-detail-card-heading">
                <div>
                  <span className="eyebrow">QUOTATION &amp; BILLING LINKAGE</span>
                  <h2>Linked Quotation &amp; Invoice</h2>
                </div>
                <ReceiptText size={18} />
              </div>

              <div className="project-info-grid">
                <InfoCard
                  label="Quotation ID"
                  value={quotation?.id ?? selected.quotationId ?? `QTN-${selected.id.replace("PRJ-", "")}`}
                />
                <InfoCard
                  label="Quotation Status"
                  value={quotation?.status ?? projectApproval}
                />
                <InfoCard
                  label="Quoted Amount"
                  value={formatCurr(quotation?.amount ?? financialSummary.quotedTotal, currency)}
                />
                <InfoCard
                  label="Submitted Date"
                  value={quotation?.submitted ?? selected.createdAt ?? selected.start}
                />
                <InfoCard
                  label="Linked Invoice"
                  value={invoice ? `${invoice.id} · ${formatCurr(invoice.amount, currency)} (${invoice.paymentStatus})` : "Not yet invoiced"}
                />
                <InfoCard label="Payment Terms" value={quotation?.paymentTerm ?? selected.paymentTerms ?? "30 days"} />
              </div>

              <div className="pw-detail-cta-row">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={onQuotationAction}
                >
                  <FileText size={14} /> {quotation ? "Open Quotation" : "Create / View Quotation"}
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={onInvoiceAction}
                >
                  <ReceiptText size={14} /> {invoice ? "Open Invoice" : "Go to Invoices"}
                </button>
              </div>
            </section>
          </div>
        )}

        {/* TAB 5: DOCUMENTS */}
        {activeTab === "Documents" && (
          <div className="pw-detail-body">
            <section className="project-detail-card">
              <div className="project-detail-card-heading">
                <div>
                  <span className="eyebrow">PROJECT REPOSITORY</span>
                  <h2>Attached Briefs, Call Sheets &amp; Permits</h2>
                </div>
                <FolderOpen size={18} />
              </div>

              {onAddDocument && (
                <form className="pw-doc-form" onSubmit={handleCreateDoc}>
                  <input
                    required
                    placeholder="Document title (e.g. Location Permit - Kabul)"
                    value={docForm.title}
                    onChange={(e) => setDocForm((f) => ({ ...f, title: e.target.value }))}
                  />
                  <select
                    value={docForm.documentType}
                    onChange={(e) =>
                      setDocForm((f) => ({ ...f, documentType: e.target.value }))
                    }
                  >
                    <option value="Project Brief">Project Brief</option>
                    <option value="Statement of Work">Statement of Work</option>
                    <option value="Call Sheet">Call Sheet</option>
                    <option value="Location Permit">Location Permit</option>
                    <option value="Contract">Contract</option>
                    <option value="Other">Other</option>
                  </select>
                  <input
                    required
                    placeholder="File name or URL reference"
                    value={docForm.fileRef}
                    onChange={(e) => setDocForm((f) => ({ ...f, fileRef: e.target.value }))}
                  />
                  <button type="submit" className="button button-primary" disabled={savingDoc}>
                    <Plus size={14} /> {savingDoc ? "Adding..." : "Attach Document"}
                  </button>
                </form>
              )}

              {projectDocuments.length > 0 ? (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Title</th>
                        <th>Type</th>
                        <th>Reference</th>
                        <th>Uploaded By</th>
                        <th>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {projectDocuments.map((doc) => (
                        <tr key={doc.id}>
                          <td><strong>{doc.title}</strong></td>
                          <td>{doc.documentType}</td>
                          <td>{doc.fileRef}</td>
                          <td>{doc.uploadedBy}</td>
                          <td className="tabular-nums">{doc.uploadedAt}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="pw-empty-box">
                  <FolderOpen size={24} />
                  <strong>No documents attached yet</strong>
                  <p>Attach call sheets, contracts, location permits, or creative briefs above.</p>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 6: ACTIVITY */}
        {activeTab === "Activity" && (
          <div className="pw-detail-body">
            <section className="project-detail-card">
              <div className="project-detail-card-heading">
                <div>
                  <span className="eyebrow">AUDIT &amp; WORKFLOW TIMELINE</span>
                  <h2>Project Activity History</h2>
                </div>
                <Activity size={18} />
              </div>

              <div className="pw-activity-list">
                {projectActivity.map((log) => (
                  <div key={log.id} className="pw-activity-item">
                    <div>
                      <strong>{log.action}</strong>
                      <p>{log.summary}</p>
                    </div>
                    <div className="pw-activity-meta tabular-nums">
                      <span><Users size={12} /> {log.actorName} ({log.actorRole.toUpperCase()})</span>
                      <time>{log.createdAt.slice(0, 10)}</time>
                    </div>
                  </div>
                ))}
                {(selected.submissionHistory ?? []).map((entry, idx) => (
                  <div key={`sub-${idx}`} className="pw-activity-item">
                    <div>
                      <strong>{entry.status}</strong>
                      <p>Workflow state updated by {entry.actor}</p>
                    </div>
                    <div className="pw-activity-meta tabular-nums">
                      <span>{entry.actor}</span>
                      <time>{entry.date}</time>
                    </div>
                  </div>
                ))}
                {projectActivity.length === 0 && (selected.submissionHistory ?? []).length === 0 && (
                  <div className="pw-empty-box">
                    <Activity size={24} />
                    <strong>No recorded workflow events yet</strong>
                    <p>Submissions, approvals, edits, and document uploads appear here automatically.</p>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </section>
    </div>
  );
}
