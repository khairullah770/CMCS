"use client";

import React, { ChangeEvent, FormEvent, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FilterX,
  FolderKanban,
  Mail,
  Plus,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { Project, User } from "../../lib/types";
import {
  attendanceToday,
  employeeAttendance,
  formatDate,
  parseDate,
  users,
} from "../../lib/dummy-data/mock-data";
import { PageHeader } from "../common/PageHeader";
import { StatCard } from "../common/StatCard";
import {
  AttendanceAnalytics,
  FlattenedAttendanceRecord,
} from "./AttendanceAnalytics";
import {
  DirectoryEmployee,
  EmployeeAvatar,
  EmployeeDirectorySection,
} from "./EmployeeDirectorySection";
import { EmployeePerformanceSection } from "./EmployeePerformanceSection";

const employeeDepartments = [
  "CEO",
  "Head of Operations",
  "HR",
  "Finance",
  "Technical",
  "Production",
  "Administration",
];
const roleByDepartment: Record<string, string[]> = {
  CEO: ["CEO / Founder Manager"],
  "Head of Operations": ["Head of Operations"],
  HR: ["HR Manager"],
  Finance: ["Finance Officer"],
  Technical: ["Employee"],
  Production: ["Employee"],
  Administration: ["System Administrator"],
};
const departmentCodes: Record<string, string> = {
  CEO: "CEO",
  "Head of Operations": "HOO",
  HR: "HR",
  Finance: "FIN",
  Technical: "TECH",
  Production: "PROD",
  Administration: "ADM",
};

type NewEmployee = User & {
  username: string;
  designation: string;
  joiningDate: string;
  employmentType: string;
  accountStatus: string;
  photo?: string;
};

type WorkspaceSection = "all" | "directory" | "analytics" | "history";

const DEFAULT_FROM = "2026-10-07";
const DEFAULT_TO = "2026-10-11";

function formatHistoryDate(isoDate: string): { main: string; weekday: string } {
  const parsed = parseDate(isoDate);
  return {
    main: formatDate(isoDate),
    weekday: parsed.toLocaleDateString("en-GB", { weekday: "short" }),
  };
}

function StatusBadge({ status }: { status: "Present" | "Absent" | "Late" }) {
  return (
    <span className={`status-pill ${status.toLowerCase()}`}>
      {status === "Present" && <CheckCircle2 size={12} />}
      {status === "Late" && <Clock size={12} />}
      {status === "Absent" && <XCircle size={12} />}
      <span>{status}</span>
    </span>
  );
}

export function EmployeesPage({
  projects,
  isAdministrator = false,
}: {
  projects: Project[];
  isAdministrator?: boolean;
}) {
  const [from, setFrom] = useState(DEFAULT_FROM);
  const [to, setTo] = useState(DEFAULT_TO);
  const [employee, setEmployee] = useState("All");
  const [department, setDepartment] = useState("All");
  const [status, setStatus] = useState("All");
  const [createdEmployees, setCreatedEmployees] = useState<NewEmployee[]>([]);
  const [showAddEmployee, setShowAddEmployee] = useState(false);
  const [selectedProfile, setSelectedProfile] =
    useState<DirectoryEmployee | null>(null);
  const [activeSection, setActiveSection] = useState<WorkspaceSection>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  const historyRef = useRef<HTMLDivElement | null>(null);

  const allTrackedRecords = useMemo<FlattenedAttendanceRecord[]>(
    () =>
      employeeAttendance.flatMap((item) =>
        item.records.map((record) => ({
          ...record,
          employee: item.employee,
          department: item.department,
          completedProjects: item.completedProjects,
        })),
      ),
    [],
  );

  const employees = useMemo(
    () =>
      employeeAttendance.filter(
        (item) =>
          (employee === "All" || item.employee === employee) &&
          (department === "All" || item.department === department),
      ),
    [employee, department],
  );

  const records = useMemo<FlattenedAttendanceRecord[]>(
    () =>
      employees
        .flatMap((item) =>
          item.records
            .filter(
              (record) =>
                record.date >= from &&
                record.date <= to &&
                (status === "All" || record.status === status),
            )
            .map((record) => ({
              ...record,
              employee: item.employee,
              department: item.department,
              completedProjects: item.completedProjects,
            })),
        )
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) || a.employee.localeCompare(b.employee),
        ),
    [employees, from, to, status],
  );

  const totalPages = Math.max(1, Math.ceil(records.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRecords = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return records.slice(start, start + pageSize);
  }, [records, safePage, pageSize]);

  const completedProjects = useMemo(
    () =>
      employeeAttendance.reduce(
        (total, item) => total + item.completedProjects,
        0,
      ),
    [],
  );

  const completionRate = useMemo(
    () =>
      projects.length
        ? Math.round(
            projects.reduce((total, item) => total + item.progress, 0) /
              projects.length,
          )
        : 0,
    [projects],
  );

  const directory = useMemo<DirectoryEmployee[]>(() => {
    const baseUsers: NewEmployee[] = Object.values(users).map((user) => ({
      ...user,
      username: user.email.split("@")[0],
      designation: user.role,
      joiningDate: "2026-01-01",
      employmentType: "Full-time",
      accountStatus: "Active",
    }));

    return [...baseUsers, ...createdEmployees].map((member) => {
      const todayEntry = attendanceToday.find(
        (item) => item.name === member.name,
      );
      const attendanceProfile = employeeAttendance.find(
        (item) => item.employee === member.name,
      );
      const ownedProjectsCount = projects.filter(
        (project) =>
          project.owner === member.name ||
          project.assignedEmployees?.includes(member.name),
      ).length;

      return {
        ...member,
        todayStatus: todayEntry?.status,
        todayTime: todayEntry?.time,
        completedProjects: attendanceProfile?.completedProjects,
        ownedProjectsCount,
      };
    });
  }, [createdEmployees, projects]);

  const kpis = useMemo(() => {
    const trackedCount = attendanceToday.length;
    const presentToday = attendanceToday.filter(
      (item) => item.status === "Present",
    ).length;
    const absentToday = attendanceToday.filter(
      (item) => item.status === "Absent",
    ).length;
    const lateToday = attendanceToday.filter(
      (item) => item.status === "Late",
    ).length;

    const sortedDates = Array.from(
      new Set(allTrackedRecords.map((item) => item.date)),
    ).sort();
    const latestDate = sortedDates[sortedDates.length - 1];
    const previousDate = sortedDates[sortedDates.length - 2];

    const previousDayRecords = previousDate
      ? allTrackedRecords.filter((item) => item.date === previousDate)
      : [];
    const prevPresent = previousDayRecords.filter(
      (item) => item.status === "Present",
    ).length;
    const prevAbsent = previousDayRecords.filter(
      (item) => item.status === "Absent",
    ).length;

    const presentDelta = presentToday - prevPresent;
    const absentDelta = absentToday - prevAbsent;

    const totalLateLogged = allTrackedRecords.filter(
      (item) => item.status === "Late",
    ).length;
    const filteredLate = records.filter((item) => item.status === "Late").length;
    const departmentCount = new Set(directory.map((item) => item.department))
      .size;

    const presentPct = trackedCount
      ? Math.round((presentToday / trackedCount) * 100)
      : 0;
    const absentPct = trackedCount
      ? Math.round((absentToday / trackedCount) * 100)
      : 0;

    return {
      totalEmployees: directory.length,
      departmentCount,
      presentToday,
      presentSub: `${presentPct}% of ${trackedCount} tracked${
        previousDate
          ? ` · ${presentDelta >= 0 ? `+${presentDelta}` : presentDelta} vs ${formatDate(previousDate)}`
          : ""
      }`,
      absentToday,
      absentSub: `${absentPct}% of ${trackedCount} tracked${
        previousDate
          ? ` · ${absentDelta >= 0 ? `+${absentDelta}` : absentDelta} vs ${formatDate(previousDate)}`
          : ""
      }`,
      lateToday,
      lateSub: `${totalLateLogged} total in ${sortedDates.length}-day log · ${filteredLate} in filter`,
      completedProjects,
      completedSub: `${completionRate}% avg active progress · ${projects.length} projects`,
      latestDate,
    };
  }, [
    allTrackedRecords,
    completedProjects,
    completionRate,
    directory,
    projects.length,
    records,
  ]);

  const departments = useMemo(
    () =>
      Array.from(new Set(employeeAttendance.map((item) => item.department))),
    [],
  );

  const hasCustomFilters =
    from !== DEFAULT_FROM ||
    to !== DEFAULT_TO ||
    employee !== "All" ||
    department !== "All" ||
    status !== "All";

  const resetFilters = () => {
    setFrom(DEFAULT_FROM);
    setTo(DEFAULT_TO);
    setEmployee("All");
    setDepartment("All");
    setStatus("All");
    setPage(1);
  };

  const jumpToEmployeeHistory = (employeeName: string) => {
    setEmployee(employeeName);
    setDepartment("All");
    setPage(1);
    if (activeSection !== "all" && activeSection !== "history") {
      setActiveSection("history");
    }
    window.setTimeout(() => {
      historyRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 60);
  };

  return (
    <section className="page-section employees-workspace">
      <PageHeader
        eyebrow={
          isAdministrator ? "ADMINISTRATION / EMPLOYEES" : "PEOPLE / EMPLOYEES"
        }
        title="Workforce & Attendance"
        copy={
          isAdministrator
            ? "Manage employee accounts, monitor daily attendance analytics, and review delivery performance."
            : "Monitor workforce attendance analytics, directory records, and project delivery performance."
        }
        action={isAdministrator ? "Add employee" : undefined}
        onAction={isAdministrator ? () => setShowAddEmployee(true) : undefined}
      />

      {isAdministrator && (
        <div className="employee-admin-callout">
          <ShieldCheck size={18} />
          <span>
            <strong>Administrator access</strong>
            <small>
              Account access is managed here. Project leadership and financial
              approval permissions remain separate.
            </small>
          </span>
        </div>
      )}

      {/* 1. Executive HR KPI Strip */}
      <section className="emp-kpi-grid" aria-label="Workforce summary metrics">
        <StatCard
          label="Total employees"
          value={String(kpis.totalEmployees)}
          sub={`${kpis.departmentCount} departments · ${employeeAttendance.length} attendance-tracked`}
          icon={Users}
          tone="blue"
        />
        <StatCard
          label="Present today"
          value={String(kpis.presentToday)}
          sub={kpis.presentSub}
          icon={UserCheck}
          tone="green"
        />
        <StatCard
          label="Absent today"
          value={String(kpis.absentToday)}
          sub={kpis.absentSub}
          icon={UserX}
          tone="red"
        />
        <StatCard
          label="Late arrivals"
          value={String(kpis.lateToday)}
          sub={kpis.lateSub}
          icon={Clock}
          tone="amber"
        />
        <StatCard
          label="Completed projects"
          value={String(kpis.completedProjects)}
          sub={kpis.completedSub}
          icon={CheckCircle2}
          tone="blue"
        />
      </section>

      {/* Workspace Section Focus Bar */}
      <div className="emp-workspace-nav">
        <div
          className="emp-section-tabs"
          role="tablist"
          aria-label="Employees workspace views"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === "all"}
            className={activeSection === "all" ? "is-active" : ""}
            onClick={() => setActiveSection("all")}
          >
            All sections
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === "analytics"}
            className={activeSection === "analytics" ? "is-active" : ""}
            onClick={() => setActiveSection("analytics")}
          >
            Analytics & performance
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === "directory"}
            className={activeSection === "directory" ? "is-active" : ""}
            onClick={() => setActiveSection("directory")}
          >
            Employee directory
            <span className="emp-tab-count">{directory.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === "history"}
            className={activeSection === "history" ? "is-active" : ""}
            onClick={() => setActiveSection("history")}
          >
            Attendance history
            <span className="emp-tab-count">{records.length}</span>
          </button>
        </div>

        <span className="emp-workspace-range">
          Active log range: {formatDate(from)} – {formatDate(to)}
        </span>
      </div>

      {/* 2. Attendance Analytics (Daily/Weekly Trend + Distribution) */}
      {(activeSection === "all" || activeSection === "analytics") && (
        <AttendanceAnalytics
          records={records}
          allTrackedRecords={allTrackedRecords}
          from={from}
          to={to}
        />
      )}

      {/* 3. Employee Directory */}
      {(activeSection === "all" || activeSection === "directory") && (
        <EmployeeDirectorySection
          directory={directory}
          projects={projects}
          isAdministrator={isAdministrator}
          onAddEmployee={() => setShowAddEmployee(true)}
          onSelectEmployee={setSelectedProfile}
          onFilterAttendance={jumpToEmployeeHistory}
        />
      )}

      {/* 4. Employee Performance */}
      {(activeSection === "all" || activeSection === "analytics") && (
        <EmployeePerformanceSection
          projects={projects}
          selectedEmployeeName={employee}
          onSelectEmployeeName={(name) => {
            setEmployee(name);
            setPage(1);
          }}
        />
      )}

      {/* 5. Attendance History */}
      {(activeSection === "all" || activeSection === "history") && (
        <div className="panel employee-history" ref={historyRef} id="attendance-history">
          <div className="panel-heading emp-panel-head-row">
            <div>
              <h2>Complete attendance history</h2>
              <p>
                {records.length} record{records.length === 1 ? "" : "s"} match the
                selected filters.
              </p>
            </div>
            {hasCustomFilters && (
              <button
                type="button"
                className="button button-secondary"
                onClick={resetFilters}
              >
                <RotateCcw size={14} /> Reset filters
              </button>
            )}
          </div>

          <div className="emp-history-filters">
            <label>
              <span>From</span>
              <input
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label>
              <span>To</span>
              <input
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label>
              <span>Employee</span>
              <select
                value={employee}
                onChange={(e) => {
                  setEmployee(e.target.value);
                  setPage(1);
                }}
              >
                <option value="All">All employees</option>
                {employeeAttendance.map((item) => (
                  <option key={item.employee} value={item.employee}>
                    {item.employee}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Department</span>
              <select
                value={department}
                onChange={(e) => {
                  setDepartment(e.target.value);
                  setPage(1);
                }}
              >
                <option value="All">All departments</option>
                {departments.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Attendance status</span>
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="All">All statuses</option>
                <option value="Present">Present</option>
                <option value="Absent">Absent</option>
                <option value="Late">Late</option>
              </select>
            </label>
          </div>

          {records.length ? (
            <>
              {/* Desktop & Tablet Table */}
              <div className="table-wrap emp-history-table-desktop">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Employee</th>
                      <th>Department</th>
                      <th>Attendance</th>
                      <th>Check-in time</th>
                      <th className="emp-col-num">Completed projects</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedRecords.map((record) => {
                      const formatted = formatHistoryDate(record.date);
                      return (
                        <tr key={`${record.employee}-${record.date}`}>
                          <td>
                            <div className="emp-date-cell">
                              <strong>{formatted.main}</strong>
                              <span>{formatted.weekday}</span>
                            </div>
                          </td>
                          <td>
                            <div className="emp-table-person">
                              <EmployeeAvatar
                                employee={{
                                  name: record.employee,
                                  firstName:
                                    record.employee.split(" ")[0] ??
                                    record.employee,
                                  department: record.department,
                                }}
                                size="sm"
                              />
                              <strong>{record.employee}</strong>
                            </div>
                          </td>
                          <td>{record.department}</td>
                          <td>
                            <StatusBadge status={record.status} />
                          </td>
                          <td className="emp-mono-cell">{record.time}</td>
                          <td className="emp-col-num emp-num-strong">
                            {record.completedProjects}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List (avoids cramped horizontal scroll on phones) */}
              <div className="emp-history-cards-mobile">
                {paginatedRecords.map((record) => {
                  const formatted = formatHistoryDate(record.date);
                  return (
                    <article
                      className="emp-history-mobile-card"
                      key={`m-${record.employee}-${record.date}`}
                    >
                      <div className="emp-history-mobile-head">
                        <div className="emp-table-person">
                          <EmployeeAvatar
                            employee={{
                              name: record.employee,
                              firstName:
                                record.employee.split(" ")[0] ?? record.employee,
                              department: record.department,
                            }}
                            size="sm"
                          />
                          <div>
                            <strong>{record.employee}</strong>
                            <small>{record.department}</small>
                          </div>
                        </div>
                        <StatusBadge status={record.status} />
                      </div>
                      <div className="emp-history-mobile-meta">
                        <span>
                          <small>Date</small>
                          <strong>
                            {formatted.weekday}, {formatted.main}
                          </strong>
                        </span>
                        <span>
                          <small>Check-in</small>
                          <strong className="emp-mono-code">
                            {record.time}
                          </strong>
                        </span>
                        <span>
                          <small>Projects</small>
                          <strong>{record.completedProjects}</strong>
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Pagination Footer */}
              <div className="emp-pagination">
                <div className="emp-pagination-info">
                  <span>
                    Showing{" "}
                    <strong>{(safePage - 1) * pageSize + 1}</strong>–
                    <strong>
                      {Math.min(safePage * pageSize, records.length)}
                    </strong>{" "}
                    of <strong>{records.length}</strong> records
                  </span>
                  <label className="emp-page-size">
                    <span>Rows</span>
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setPage(1);
                      }}
                    >
                      <option value={8}>8</option>
                      <option value={15}>15</option>
                      <option value={25}>25</option>
                    </select>
                  </label>
                </div>

                {totalPages > 1 && (
                  <div className="emp-pagination-controls">
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft size={14} /> Previous
                    </button>
                    <div className="emp-page-numbers">
                      {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                        (pageNum) => (
                          <button
                            key={pageNum}
                            type="button"
                            className={`emp-page-btn ${
                              pageNum === safePage ? "is-active" : ""
                            }`}
                            onClick={() => setPage(pageNum)}
                            aria-current={
                              pageNum === safePage ? "page" : undefined
                            }
                          >
                            {pageNum}
                          </button>
                        ),
                      )}
                    </div>
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={safePage >= totalPages}
                      onClick={() =>
                        setPage((p) => Math.min(totalPages, p + 1))
                      }
                    >
                      Next <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="empty-state">
              <FilterX size={28} />
              <h3>No attendance records found</h3>
              <p>
                Adjust the date range, department, status, or employee filters to
                inspect check-in history.
              </p>
              {hasCustomFilters && (
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={resetFilters}
                >
                  <RotateCcw size={14} /> Reset filters
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {selectedProfile && (
        <EmployeeDetailDialog
          employee={selectedProfile}
          projects={projects}
          onClose={() => setSelectedProfile(null)}
          onViewLogs={() => {
            const targetName = selectedProfile.name;
            setSelectedProfile(null);
            jumpToEmployeeHistory(targetName);
          }}
        />
      )}

      {showAddEmployee && (
        <AddEmployeeDialog
          existingEmployees={directory}
          onClose={() => setShowAddEmployee(false)}
          onCreate={(created) => {
            setCreatedEmployees((current) => [...current, created]);
            setShowAddEmployee(false);
          }}
        />
      )}
    </section>
  );
}

function EmployeeDetailDialog({
  employee,
  projects,
  onClose,
  onViewLogs,
}: {
  employee: DirectoryEmployee;
  projects: Project[];
  onClose: () => void;
  onViewLogs: () => void;
}) {
  const attendanceEntry = employeeAttendance.find(
    (item) => item.employee === employee.name,
  );
  const assignedProjects = projects.filter(
    (project) =>
      project.owner === employee.name ||
      project.assignedEmployees?.includes(employee.name),
  );

  return (
    <div className="employee-dialog-backdrop" onClick={onClose}>
      <div
        className="panel emp-detail-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="emp-detail-name"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="emp-detail-header">
          <div className="emp-detail-identity">
            <EmployeeAvatar employee={employee} size="lg" />
            <div>
              <span className="eyebrow">
                {employee.department} · {employee.employeeId}
              </span>
              <h2 id="emp-detail-name">{employee.name}</h2>
              <p>{employee.designation}</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close employee profile"
          >
            <X size={18} />
          </button>
        </div>

        <div className="emp-detail-grid">
          <div className="emp-detail-item">
            <small>Email</small>
            <strong>
              <Mail size={13} /> {employee.email}
            </strong>
          </div>
          <div className="emp-detail-item">
            <small>Account status</small>
            <strong>{employee.accountStatus}</strong>
          </div>
          <div className="emp-detail-item">
            <small>Employment type</small>
            <strong>{employee.employmentType}</strong>
          </div>
          <div className="emp-detail-item">
            <small>Joining date</small>
            <strong>{formatDate(employee.joiningDate)} 2026</strong>
          </div>
        </div>

        <div className="emp-detail-section">
          <h3>
            <FolderKanban size={15} /> Workspace projects ({assignedProjects.length})
          </h3>
          {assignedProjects.length ? (
            <div className="emp-detail-list">
              {assignedProjects.map((project) => (
                <div className="emp-detail-list-row" key={project.id}>
                  <div>
                    <strong>{project.name}</strong>
                    <span>
                      {project.id} · {project.client} · {project.progress}%
                    </span>
                  </div>
                  <span
                    className={`status-pill ${project.status
                      .toLowerCase()
                      .replace(/\s+/g, "-")}`}
                  >
                    {project.status}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="emp-detail-empty">
              No active workspace projects owned by {employee.firstName}.
              {attendanceEntry
                ? ` ${attendanceEntry.completedProjects} historical projects completed.`
                : ""}
            </p>
          )}
        </div>

        {attendanceEntry && (
          <div className="emp-detail-section">
            <h3>
              <CalendarDays size={15} /> Recent attendance ({attendanceEntry.records.length} days)
            </h3>
            <div className="emp-detail-list">
              {attendanceEntry.records.slice(0, 5).map((rec) => (
                <div className="emp-detail-list-row" key={rec.date}>
                  <div>
                    <strong>{formatDate(rec.date)}</strong>
                    <span className="emp-mono-code">Check-in: {rec.time}</span>
                  </div>
                  <StatusBadge status={rec.status} />
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="employee-dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
          >
            Close
          </button>
          {attendanceEntry && (
            <button
              type="button"
              className="button button-primary"
              onClick={onViewLogs}
            >
              Filter attendance history
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function AddEmployeeDialog({
  existingEmployees,
  onClose,
  onCreate,
}: {
  existingEmployees: NewEmployee[];
  onClose: () => void;
  onCreate: (employee: NewEmployee) => void;
}) {
  const [step, setStep] = useState<"form" | "confirm">("form");
  const [showPassword, setShowPassword] = useState(false);
  const [photo, setPhoto] = useState<string>("");
  const [photoName, setPhotoName] = useState<string>("");
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    employeeId: "",
    department: "Technical",
    designation: "Employee",
    joiningDate: "2026-10-13",
    employmentType: "Full-time",
    accountStatus: "Active",
    username: "",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const update = (key: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPhoto(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const generateId = (department: string) => {
    const prefix = departmentCodes[department] ?? "EMP";
    const nextNumber =
      existingEmployees.filter((item) =>
        item.employeeId.startsWith(`CHN-${prefix}-`),
      ).length + 1;
    return `CHN-${prefix}-${String(nextNumber).padStart(3, "0")}`;
  };

  const validate = () => {
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = "Full name is required.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
      next.email = "Enter a valid email address.";
    if (!form.department) next.department = "Select a department.";
    if (!form.designation) next.designation = "Select a role.";
    if (!form.username.trim()) next.username = "Username is required.";
    if (form.password.length < 8) next.password = "Use at least 8 characters.";
    if (form.password !== form.confirmPassword)
      next.confirmPassword = "Passwords do not match.";
    const candidateEmployeeId =
      form.employeeId.trim() || generateId(form.department);
    const duplicate = existingEmployees.find(
      (item) =>
        item.email.toLowerCase() === form.email.trim().toLowerCase() ||
        item.employeeId.toLowerCase() === candidateEmployeeId.toLowerCase() ||
        item.username.toLowerCase() === form.username.trim().toLowerCase(),
    );
    if (duplicate) {
      if (duplicate.email.toLowerCase() === form.email.trim().toLowerCase())
        next.email = "This email is already in use.";
      if (
        duplicate.employeeId.toLowerCase() === candidateEmployeeId.toLowerCase()
      )
        next.employeeId = "This employee ID is already in use.";
      if (
        duplicate.username.toLowerCase() === form.username.trim().toLowerCase()
      )
        next.username = "This username is already in use.";
    }
    setErrors(next);
    return !Object.keys(next).length;
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step === "form" && validate()) setStep("confirm");
  };

  const effectiveEmployeeId = form.employeeId || generateId(form.department);

  const create = () => {
    const [firstName] = form.name.trim().split(/\s+/);
    const employee: NewEmployee = {
      employeeId: form.employeeId || generateId(form.department),
      email: form.email.trim(),
      password: "",
      name: form.name.trim(),
      firstName,
      role: form.designation,
      department: form.department,
      username: form.username.trim(),
      designation: form.designation,
      joiningDate: form.joiningDate,
      employmentType: form.employmentType,
      accountStatus: form.accountStatus,
      photo: photo || undefined,
    };
    void fetch("/api/employees", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-cmcs-role": "admin",
        "x-cmcs-actor": "System Administrator",
      },
      body: JSON.stringify({
        employeeId: employee.employeeId,
        name: employee.name,
        firstName: employee.firstName,
        email: employee.email,
        role: employee.role,
        designation: employee.designation,
        department: employee.department,
        employmentType: employee.employmentType,
      }),
    }).catch(() => {
      // Directory local state still updated cleanly
    });
    onCreate(employee);
  };

  return (
    <div className="employee-dialog-backdrop" onClick={onClose}>
      <div
        className="panel employee-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        {step === "confirm" ? (
          <div className="employee-confirmation">
            <span className="employee-confirmation-icon">
              <CheckCircle2 size={24} />
            </span>
            <span className="eyebrow">READY TO CREATE</span>
            <h2>Confirm employee account</h2>
            <p>
              Review the account details before adding this employee to the
              directory.
            </p>
            <div className="employee-confirmation-summary">
              <strong>{form.name}</strong>
              <span>
                {form.designation} · {form.department}
              </span>
              <span>
                {form.email} · {effectiveEmployeeId}
              </span>
            </div>
            <div className="employee-secure-note">
              <ShieldCheck size={15} />
              <span>
                Initial credentials are handled securely and will not be stored
                as plain text in the employee directory.
              </span>
            </div>
            <div className="employee-dialog-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setStep("form")}
              >
                Back to edit
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={create}
              >
                Create employee
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div className="panel-heading employee-dialog-heading">
              <div>
                <span className="eyebrow">ADMINISTRATION / NEW ACCOUNT</span>
                <h2>Add employee</h2>
                <p>
                  Create an employee account with controlled workspace access.
                </p>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={onClose}
                aria-label="Close add employee dialog"
              >
                <X size={17} />
              </button>
            </div>
            <div className="employee-form-sections">
              <fieldset>
                <legend>Personal information</legend>
                <div className="employee-form-grid">
                  <Field label="Full name" required error={errors.name}>
                    <input
                      value={form.name}
                      onChange={(event) => update("name", event.target.value)}
                      placeholder="e.g. Sara Ahmad"
                      autoFocus
                    />
                  </Field>
                  <Field label="Email address" required error={errors.email}>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(event) => update("email", event.target.value)}
                      placeholder="sara@chinar.tv"
                    />
                  </Field>
                  <Field label="Phone number">
                    <input
                      value={form.phone}
                      onChange={(event) => update("phone", event.target.value)}
                      placeholder="+93 700 000 000"
                    />
                  </Field>
                  <Field label="Employee photo">
                    <label className="employee-photo-input">
                      <Plus size={14} />{" "}
                      <span>{photoName || "Upload photo"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoChange}
                      />
                    </label>
                  </Field>
                </div>
              </fieldset>
              <fieldset>
                <legend>Employment details</legend>
                <div className="employee-form-grid">
                  <Field label="Employee ID" required error={errors.employeeId}>
                    <div className="employee-id-field">
                      <input
                        value={form.employeeId || generateId(form.department)}
                        onChange={(event) =>
                          update("employeeId", event.target.value)
                        }
                      />
                      <small>Auto-generated</small>
                    </div>
                  </Field>
                  <Field label="Department" required error={errors.department}>
                    <select
                      value={form.department}
                      onChange={(event) => {
                        update("department", event.target.value);
                        update(
                          "designation",
                          roleByDepartment[event.target.value]?.[0] ??
                            "Employee",
                        );
                        update("employeeId", "");
                      }}
                    >
                      <option value="">Select department</option>
                      {employeeDepartments.map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label="Designation / job title"
                    required
                    error={errors.designation}
                  >
                    <select
                      value={form.designation}
                      onChange={(event) =>
                        update("designation", event.target.value)
                      }
                    >
                      {(roleByDepartment[form.department] ?? []).map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Joining date">
                    <input
                      type="date"
                      value={form.joiningDate}
                      onChange={(event) =>
                        update("joiningDate", event.target.value)
                      }
                    />
                  </Field>
                  <Field label="Employment type">
                    <select
                      value={form.employmentType}
                      onChange={(event) =>
                        update("employmentType", event.target.value)
                      }
                    >
                      <option>Full-time</option>
                      <option>Part-time</option>
                      <option>Contract</option>
                    </select>
                  </Field>
                  <Field label="Account status">
                    <select
                      value={form.accountStatus}
                      onChange={(event) =>
                        update("accountStatus", event.target.value)
                      }
                    >
                      <option>Active</option>
                      <option>Inactive</option>
                    </select>
                  </Field>
                </div>
              </fieldset>
              <fieldset>
                <legend>Account access</legend>
                <div className="employee-form-grid">
                  <Field label="Username" required error={errors.username}>
                    <input
                      value={form.username}
                      onChange={(event) =>
                        update("username", event.target.value)
                      }
                      placeholder="Choose a unique username"
                    />
                  </Field>
                  <Field label="Role">
                    <input value={form.designation} readOnly />
                  </Field>
                  <Field
                    label="Initial password"
                    required
                    error={errors.password}
                  >
                    <div className="employee-password-field">
                      <input
                        type={showPassword ? "text" : "password"}
                        value={form.password}
                        onChange={(event) =>
                          update("password", event.target.value)
                        }
                        placeholder="Minimum 8 characters"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((visible) => !visible)}
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                      >
                        {showPassword ? (
                          <EyeOff size={14} />
                        ) : (
                          <Eye size={14} />
                        )}
                      </button>
                    </div>
                  </Field>
                  <Field
                    label="Confirm password"
                    required
                    error={errors.confirmPassword}
                  >
                    <input
                      type="password"
                      value={form.confirmPassword}
                      onChange={(event) =>
                        update("confirmPassword", event.target.value)
                      }
                      placeholder="Re-enter password"
                    />
                  </Field>
                </div>
                <p className="employee-security-hint">
                  <ShieldCheck size={14} /> Password is used only during account
                  setup and is not shown in the employee directory.
                </p>
              </fieldset>
            </div>
            <div className="employee-dialog-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={onClose}
              >
                Cancel
              </button>
              <button className="button button-primary" type="submit">
                Review and create <Plus size={14} />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  required,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`employee-form-field ${error ? "has-error" : ""}`}>
      <span>
        {label}
        {required && <b>*</b>}
      </span>
      {children}
      {error && <small>{error}</small>}
    </label>
  );
}
