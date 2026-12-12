"use client";

import React, { useMemo } from "react";
import { Award, CheckCircle2, Clock3, FolderCheck } from "lucide-react";
import { employeeAttendance, users } from "../../lib/dummy-data/mock-data";
import { Project } from "../../lib/types";
import { EmployeeAvatar } from "./EmployeeDirectorySection";

function parseMinutes(value: string): number | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const period = match[3].toUpperCase();
  if (period === "PM" && hours !== 12) hours += 12;
  if (period === "AM" && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function formatMinutes(totalMinutes: number): string {
  const rounded = Math.round(totalMinutes);
  const hours24 = Math.floor(rounded / 60) % 24;
  const minutes = rounded % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, "0")}:${String(minutes).padStart(2, "0")} ${period}`;
}

export function EmployeePerformanceSection({
  projects,
  selectedEmployeeName,
  onSelectEmployeeName,
}: {
  projects: Project[];
  selectedEmployeeName: string;
  onSelectEmployeeName: (name: string) => void;
}) {
  const userLookup = useMemo(() => {
    const map = new Map<string, { role: string; department: string }>();
    for (const u of Object.values(users)) {
      map.set(u.name, { role: u.role, department: u.department });
    }
    return map;
  }, []);

  const metrics = useMemo(() => {
    const maxCompleted = Math.max(
      1,
      ...employeeAttendance.map((item) => item.completedProjects),
    );

    return employeeAttendance
      .map((item) => {
        const totalDays = item.records.length;
        const presentDays = item.records.filter(
          (r) => r.status === "Present",
        ).length;
        const lateDays = item.records.filter((r) => r.status === "Late").length;
        const absentDays = item.records.filter(
          (r) => r.status === "Absent",
        ).length;
        const attendancePct = totalDays
          ? Math.round(((presentDays + lateDays) / totalDays) * 100)
          : 0;
        const onTimePct = totalDays
          ? Math.round((presentDays / totalDays) * 100)
          : 0;
        const projectBarPct = Math.round(
          (item.completedProjects / maxCompleted) * 100,
        );

        const validTimes = item.records
          .map((r) => parseMinutes(r.time))
          .filter((m): m is number => m !== null);
        const avgCheckInMinutes = validTimes.length
          ? validTimes.reduce((sum, m) => sum + m, 0) / validTimes.length
          : null;

        const activeOwnedProjects = projects.filter(
          (p) =>
            p.owner === item.employee ||
            p.assignedEmployees?.includes(item.employee),
        ).length;

        const profile = userLookup.get(item.employee);

        return {
          employee: item.employee,
          department: item.department,
          role: profile?.role ?? item.department,
          completedProjects: item.completedProjects,
          projectBarPct,
          totalDays,
          presentDays,
          lateDays,
          absentDays,
          attendancePct,
          onTimePct,
          avgCheckInMinutes,
          avgCheckInLabel:
            avgCheckInMinutes !== null ? formatMinutes(avgCheckInMinutes) : "—",
          activeOwnedProjects,
        };
      })
      .sort((a, b) => b.completedProjects - a.completedProjects);
  }, [projects, userLookup]);

  const highlights = useMemo(() => {
    const topContributor = metrics[0] ?? null;
    const mostPunctual = [...metrics].sort(
      (a, b) =>
        b.onTimePct - a.onTimePct ||
        b.attendancePct - a.attendancePct ||
        b.completedProjects - a.completedProjects,
    )[0];
    const earliestArrival = [...metrics]
      .filter((m) => m.avgCheckInMinutes !== null)
      .sort(
        (a, b) =>
          (a.avgCheckInMinutes ?? Number.MAX_SAFE_INTEGER) -
          (b.avgCheckInMinutes ?? Number.MAX_SAFE_INTEGER),
      )[0];

    return { topContributor, mostPunctual, earliestArrival };
  }, [metrics]);

  return (
    <section className="panel emp-performance-section" aria-label="Employee performance">
      <div className="panel-heading emp-panel-head-row">
        <div>
          <h2>Employee performance & delivery</h2>
          <p>
            Completed project output, attendance consistency, and on-time check-in rates across tracked staff.
          </p>
        </div>
        {selectedEmployeeName !== "All" && (
          <button
            type="button"
            className="button button-secondary"
            onClick={() => onSelectEmployeeName("All")}
          >
            Show all in history
          </button>
        )}
      </div>

      <div className="emp-perf-highlights">
        <div className="emp-perf-highlight">
          <div className="emp-perf-highlight-icon is-blue">
            <Award size={16} />
          </div>
          <div>
            <span>Top project contributor</span>
            <strong>
              {highlights.topContributor
                ? `${highlights.topContributor.employee} · ${highlights.topContributor.completedProjects} completed`
                : "—"}
            </strong>
          </div>
        </div>

        <div className="emp-perf-highlight">
          <div className="emp-perf-highlight-icon is-green">
            <CheckCircle2 size={16} />
          </div>
          <div>
            <span>Highest on-time rate</span>
            <strong>
              {highlights.mostPunctual
                ? `${highlights.mostPunctual.employee} · ${highlights.mostPunctual.onTimePct}% on-time`
                : "—"}
            </strong>
          </div>
        </div>

        <div className="emp-perf-highlight">
          <div className="emp-perf-highlight-icon is-indigo">
            <Clock3 size={16} />
          </div>
          <div>
            <span>Earliest avg check-in</span>
            <strong>
              {highlights.earliestArrival
                ? `${highlights.earliestArrival.employee} · ${highlights.earliestArrival.avgCheckInLabel}`
                : "—"}
            </strong>
          </div>
        </div>
      </div>

      <div className="emp-perf-list">
        {metrics.map((row) => {
          const isSelected = selectedEmployeeName === row.employee;
          return (
            <div
              key={row.employee}
              className={`emp-perf-row ${isSelected ? "is-selected" : ""}`}
            >
              <div className="emp-perf-person">
                <EmployeeAvatar
                  employee={{
                    name: row.employee,
                    firstName: row.employee.split(" ")[0] ?? row.employee,
                    department: row.department,
                  }}
                  size="sm"
                />
                <div className="emp-perf-person-meta">
                  <button
                    type="button"
                    className="emp-perf-name-btn"
                    onClick={() =>
                      onSelectEmployeeName(isSelected ? "All" : row.employee)
                    }
                    title="Filter attendance history by this employee"
                  >
                    {row.employee}
                  </button>
                  <span>
                    {row.department} · {row.role}
                  </span>
                </div>
              </div>

              <div className="emp-perf-metric">
                <div className="emp-perf-metric-head">
                  <span>
                    <FolderCheck size={13} /> Completed projects
                  </span>
                  <strong>
                    {row.completedProjects}
                    {row.activeOwnedProjects > 0
                      ? ` · ${row.activeOwnedProjects} active`
                      : ""}
                  </strong>
                </div>
                <div className="emp-progress-track" aria-hidden="true">
                  <div
                    className="emp-progress-fill is-blue"
                    style={{ width: `${row.projectBarPct}%` }}
                  />
                </div>
              </div>

              <div className="emp-perf-metric">
                <div className="emp-perf-metric-head">
                  <span>Attendance rate ({row.presentDays + row.lateDays}/{row.totalDays}d)</span>
                  <strong>{row.attendancePct}%</strong>
                </div>
                <div className="emp-progress-track" aria-hidden="true">
                  <div
                    className="emp-progress-fill is-green"
                    style={{ width: `${row.attendancePct}%` }}
                  />
                </div>
              </div>

              <div className="emp-perf-breakdown">
                <div>
                  <small>On-time</small>
                  <strong>{row.onTimePct}%</strong>
                </div>
                <div>
                  <small>Late</small>
                  <strong className={row.lateDays > 0 ? "is-warn" : ""}>
                    {row.lateDays}
                  </strong>
                </div>
                <div>
                  <small>Absent</small>
                  <strong className={row.absentDays > 0 ? "is-danger" : ""}>
                    {row.absentDays}
                  </strong>
                </div>
                <div>
                  <small>Avg in</small>
                  <strong className="emp-mono-code">{row.avgCheckInLabel}</strong>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
