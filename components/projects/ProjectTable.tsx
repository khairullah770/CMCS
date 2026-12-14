"use client";

import React from "react";
import { Edit3, Eye } from "lucide-react";
import {
  Project,
  ProjectApprovalStatus,
  ProjectProgressStatus,
  Quotation,
} from "../../lib/types";
import { ProjectResourceAllocation } from "../../lib/project-types";
import { formatDate } from "../../lib/dummy-data/mock-data";

const approvalStatus = (project: Project): ProjectApprovalStatus =>
  project.approvalStatus ??
  (project.status === "Rejected" ? "Rejected" : "Approved");

const progressStatus = (project: Project): ProjectProgressStatus | null =>
  approvalStatus(project) === "Approved"
    ? project.progressStatus ?? (project.status === "Rejected" ? "Upcoming" : project.status)
    : null;

function formatProjectMoney(amount: number, currency?: "USD" | "AFN"): string {
  const num = Number.isFinite(amount) ? amount : 0;
  if (currency === "AFN") {
    return `AFN ${Math.round(num).toLocaleString("en-US")}`;
  }
  return `$${Math.round(num).toLocaleString("en-US")}`;
}

export function ProjectTable({
  projects,
  allocations = [],
  quotations = [],
  onSelect,
  onEdit,
  showStartDate = true,
}: {
  projects: Project[];
  allocations?: ProjectResourceAllocation[];
  quotations?: Quotation[];
  onSelect: (p: Project) => void;
  onEdit?: (p: Project) => void;
  showStartDate?: boolean;
}) {
  return (
    <div className="table-wrap pw-directory-wrap">
      <table className="pw-directory-table">
        <thead>
          <tr>
            <th>Project</th>
            <th>Client</th>
            <th>Manager</th>
            <th>Resources</th>
            {showStartDate && <th>Schedule</th>}
            <th>Quotation</th>
            <th>Approval</th>
            <th>Execution</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => {
            const pApproval = approvalStatus(p);
            const pProgress = progressStatus(p);
            const pAllocs = allocations.filter(
              (a) =>
                a.projectId === p.id &&
                a.bookingStatus !== "Released" &&
                a.bookingStatus !== "Cancelled",
            );
            const staffCount =
              pAllocs.length > 0
                ? pAllocs.filter((a) => a.resourceType === "Staff").length
                : (p.assignedEmployees?.length ?? 0);
            const equipCount =
              pAllocs.length > 0
                ? pAllocs.filter((a) => a.resourceType === "Equipment").length
                : (p.selectedEquipment?.length ?? 0);
            const svcCount =
              pAllocs.length > 0
                ? pAllocs.filter((a) => a.resourceType === "Services").length
                : (p.services?.length ?? 0);

            const linkedQuote =
              quotations.find((q) => q.projectId === p.id) ??
              (p.quotationId ? { id: p.quotationId, amount: p.sellingAmount ?? p.budget } : undefined);
            const displayAmount = p.sellingAmount ?? p.budget ?? linkedQuote?.amount ?? 0;

            return (
              <tr key={p.id}>
                <td>
                  <div className="pw-proj-id-line tabular-nums">{p.id}</div>
                  <button className="project-link" onClick={() => onSelect(p)}>
                    <strong>{p.name}</strong>
                  </button>
                  <div className="pw-table-sub">
                    {p.category ?? p.department}
                    {p.city ? ` · ${p.city}` : ""}
                  </div>
                </td>
                <td>
                  <div>{p.client}</div>
                  {p.clientContactPerson && (
                    <div className="pw-table-sub">{p.clientContactPerson}</div>
                  )}
                </td>
                <td>{p.owner}</td>
                <td className="tabular-nums">
                  <div className="pw-res-summary-cell">
                    {staffCount + equipCount + svcCount > 0 ? (
                      <>
                        <span>{staffCount} Staff</span>
                        <span aria-hidden="true">·</span>
                        <span>{equipCount} Equip</span>
                        <span aria-hidden="true">·</span>
                        <span>{svcCount} Svc</span>
                      </>
                    ) : (
                      <span className="muted-value">None</span>
                    )}
                  </div>
                </td>
                {showStartDate && (
                  <td className="tabular-nums pw-schedule-cell">
                    <span>{formatDate(p.start)}</span>
                    <span className="pw-table-sub">to {formatDate(p.end)}</span>
                  </td>
                )}
                <td className="tabular-nums">
                  <strong>{formatProjectMoney(displayAmount, p.currency)}</strong>
                  <div className="pw-table-sub">
                    {linkedQuote?.id ?? `QTN-${p.id.replace("PRJ-", "")}`}
                  </div>
                </td>
                <td>
                  <span
                    className={
                      "status-pill project-approval-" +
                      pApproval.toLowerCase().replaceAll(" ", "-")
                    }
                  >
                    {pApproval}
                  </span>
                </td>
                <td>
                  {pProgress ? (
                    <span
                      className={
                        "status-pill " + pProgress.toLowerCase().replaceAll(" ", "-")
                      }
                    >
                      {pProgress}
                    </span>
                  ) : (
                    <span className="muted-value">Not started</span>
                  )}
                </td>
                <td>
                  <div className="pw-row-actions-cell">
                    <button
                      type="button"
                      className="button button-secondary pw-action-btn"
                      onClick={() => onSelect(p)}
                    >
                      <Eye size={13} /> View
                    </button>
                    {onEdit && (
                      <button
                        type="button"
                        className="button button-secondary pw-action-btn"
                        onClick={() => onEdit(p)}
                        title="Open in Project Workspace"
                      >
                        <Edit3 size={13} /> Edit
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
