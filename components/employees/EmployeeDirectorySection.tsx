"use client";

import React, { useMemo, useState } from "react";
import {
  Briefcase,
  CheckCircle2,
  Clock,
  FolderKanban,
  Layers,
  LayoutGrid,
  Search,
  UserPlus,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { AttendanceItem, Project, User } from "../../lib/types";

export type DirectoryEmployee = User & {
  username: string;
  designation: string;
  joiningDate: string;
  employmentType: string;
  accountStatus: string;
  photo?: string;
  todayStatus?: AttendanceItem["status"];
  todayTime?: string;
  completedProjects?: number;
  ownedProjectsCount: number;
};

type GroupingMode = "department" | "grid";

const departmentAccentClass = (department: string) => {
  const key = department.toLowerCase();
  if (key.includes("exec")) return "tone-navy";
  if (key.includes("oper")) return "tone-blue";
  if (key.includes("prod")) return "tone-indigo";
  if (key.includes("tech")) return "tone-cyan";
  if (key.includes("fin")) return "tone-green";
  if (key.includes("hr") || key.includes("human")) return "tone-amber";
  return "tone-slate";
};

function AttendanceStatusInline({
  status,
  time,
}: {
  status?: AttendanceItem["status"];
  time?: string;
}) {
  if (!status) {
    return (
      <span className="emp-dir-attendance-muted">
        Role account · No daily check-in log
      </span>
    );
  }

  return (
    <span className={`emp-dir-attendance is-${status.toLowerCase()}`}>
      {status === "Present" && <CheckCircle2 size={13} />}
      {status === "Late" && <Clock size={13} />}
      {status === "Absent" && <XCircle size={13} />}
      <span>
        {status} today{time && time !== "—" ? ` · ${time}` : ""}
      </span>
    </span>
  );
}

export function EmployeeAvatar({
  employee,
  size = "md",
}: {
  employee: Pick<DirectoryEmployee, "firstName" | "name" | "department" | "photo">;
  size?: "sm" | "md" | "lg";
}) {
  const initials = employee.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div
      className={`emp-avatar emp-avatar-${size} ${departmentAccentClass(employee.department)}`}
      aria-hidden="true"
    >
      {employee.photo ? (
        <img src={employee.photo} alt={employee.name} />
      ) : (
        <span>{initials || employee.firstName.slice(0, 2).toUpperCase()}</span>
      )}
    </div>
  );
}

export function EmployeeDirectorySection({
  directory,
  projects,
  isAdministrator,
  onAddEmployee,
  onSelectEmployee,
  onFilterAttendance,
}: {
  directory: DirectoryEmployee[];
  projects: Project[];
  isAdministrator: boolean;
  onAddEmployee: () => void;
  onSelectEmployee: (employee: DirectoryEmployee) => void;
  onFilterAttendance: (employeeName: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [grouping, setGrouping] = useState<GroupingMode>("department");

  const departments = useMemo(
    () =>
      Array.from(new Set(directory.map((item) => item.department))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [directory],
  );

  const filteredDirectory = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return directory.filter((item) => {
      const matchesDepartment =
        departmentFilter === "All" || item.department === departmentFilter;
      const matchesStatus =
        statusFilter === "All" || item.accountStatus === statusFilter;
      const matchesQuery =
        !needle ||
        `${item.name} ${item.designation} ${item.department} ${item.employeeId} ${item.email}`
          .toLowerCase()
          .includes(needle);
      return matchesDepartment && matchesStatus && matchesQuery;
    });
  }, [directory, query, departmentFilter, statusFilter]);

  const groupedByDepartment = useMemo(() => {
    const map = new Map<string, DirectoryEmployee[]>();
    for (const item of filteredDirectory) {
      const list = map.get(item.department) ?? [];
      list.push(item);
      map.set(item.department, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredDirectory]);

  const activeFiltersCount =
    (query ? 1 : 0) +
    (departmentFilter !== "All" ? 1 : 0) +
    (statusFilter !== "All" ? 1 : 0);

  return (
    <section className="panel emp-directory-section" aria-label="Employee directory">
      <div className="panel-heading emp-panel-head-row">
        <div>
          <h2>Employee directory</h2>
          <p>
            {filteredDirectory.length} of {directory.length} team member
            {directory.length === 1 ? "" : "s"} across {departments.length}{" "}
            departments
            {projects.length ? ` · ${projects.length} workspace projects` : ""}
          </p>
        </div>

        <div className="emp-directory-head-actions">
          <div
            className="emp-segmented"
            role="tablist"
            aria-label="Directory layout"
          >
            <button
              type="button"
              role="tab"
              aria-selected={grouping === "department"}
              className={grouping === "department" ? "is-active" : ""}
              onClick={() => setGrouping("department")}
            >
              <Layers size={14} /> By department
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={grouping === "grid"}
              className={grouping === "grid" ? "is-active" : ""}
              onClick={() => setGrouping("grid")}
            >
              <LayoutGrid size={14} /> All staff
            </button>
          </div>
          {isAdministrator && (
            <button
              type="button"
              className="button button-primary"
              onClick={onAddEmployee}
            >
              <UserPlus size={15} /> Add employee
            </button>
          )}
        </div>
      </div>

      <div className="emp-directory-toolbar">
        <label className="inline-search emp-dir-search">
          <Search size={15} />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name, role, ID, or email..."
            aria-label="Search employee directory"
          />
          {query && (
            <button
              type="button"
              className="emp-input-clear"
              onClick={() => setQuery("")}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </label>

        <div className="emp-directory-selects">
          <label className="emp-compact-select">
            <span>Department</span>
            <select
              value={departmentFilter}
              onChange={(event) => setDepartmentFilter(event.target.value)}
            >
              <option value="All">All departments</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </label>

          <label className="emp-compact-select">
            <span>Status</span>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="All">All statuses</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </label>

          {activeFiltersCount > 0 && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                setQuery("");
                setDepartmentFilter("All");
                setStatusFilter("All");
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {!filteredDirectory.length ? (
        <div className="empty-state">
          <Users size={28} />
          <h3>No matching employees</h3>
          <p>Try clearing the search term or changing department filters.</p>
        </div>
      ) : grouping === "department" ? (
        <div className="emp-dept-groups">
          {groupedByDepartment.map(([deptName, members]) => (
            <div className="emp-dept-group" key={deptName}>
              <div className="emp-dept-group-head">
                <div className="emp-dept-title">
                  <Briefcase size={14} />
                  <h3>{deptName}</h3>
                </div>
                <span className="emp-dept-count">
                  {members.length} member{members.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="emp-dir-cards-grid">
                {members.map((member) => (
                  <DirectoryCard
                    key={`${member.email}-${member.employeeId}`}
                    employee={member}
                    onSelect={() => onSelectEmployee(member)}
                    onFilterAttendance={
                      member.completedProjects !== undefined
                        ? () => onFilterAttendance(member.name)
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="emp-dir-cards-grid">
          {filteredDirectory.map((member) => (
            <DirectoryCard
              key={`${member.email}-${member.employeeId}`}
              employee={member}
              onSelect={() => onSelectEmployee(member)}
              onFilterAttendance={
                member.completedProjects !== undefined
                  ? () => onFilterAttendance(member.name)
                  : undefined
              }
            />
          ))}
        </div>
      )}
    </section>
  );
}

function DirectoryCard({
  employee,
  onSelect,
  onFilterAttendance,
}: {
  employee: DirectoryEmployee;
  onSelect: () => void;
  onFilterAttendance?: () => void;
}) {
  return (
    <article className="emp-dir-card">
      <div className="emp-dir-card-top">
        <button
          type="button"
          className="emp-dir-card-identity"
          onClick={onSelect}
        >
          <EmployeeAvatar employee={employee} size="md" />
          <div className="emp-dir-identity-text">
            <strong>{employee.name}</strong>
            <small>{employee.designation}</small>
          </div>
        </button>
        <span
          className={`status-pill ${employee.accountStatus.toLowerCase()}`}
        >
          {employee.accountStatus}
        </span>
      </div>

      <div className="emp-dir-meta-line">
        <span>{employee.department}</span>
        <span aria-hidden="true">·</span>
        <span className="emp-mono-code">{employee.employeeId}</span>
        <span aria-hidden="true">·</span>
        <span>{employee.employmentType}</span>
      </div>

      <div className="emp-dir-card-foot">
        <AttendanceStatusInline
          status={employee.todayStatus}
          time={employee.todayTime}
        />
        <div className="emp-dir-card-links">
          {employee.ownedProjectsCount > 0 && (
            <span className="emp-dir-project-count">
              <FolderKanban size={13} /> {employee.ownedProjectsCount} project
              {employee.ownedProjectsCount === 1 ? "" : "s"}
            </span>
          )}
          {onFilterAttendance && (
            <button
              type="button"
              className="text-button"
              onClick={onFilterAttendance}
            >
              Logs
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
