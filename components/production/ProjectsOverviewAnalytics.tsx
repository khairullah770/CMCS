"use client";

import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CircleDollarSign,
  Clapperboard,
  Clock3,
  FolderKanban,
} from "lucide-react";
import { Project, ProjectApprovalStatus, Quotation } from "../../lib/types";
import { ProjectResourceAllocation } from "../../lib/project-types";

const APPROVAL_STAGES: {
  key: ProjectApprovalStatus;
  label: string;
  color: string;
}[] = [
  { key: "Approved", label: "Approved", color: "#16a34a" },
  { key: "Under Review", label: "Under Review", color: "#d97706" },
  { key: "Changes Requested", label: "Changes Requested", color: "#ea580c" },
  { key: "Draft", label: "Draft", color: "#64748b" },
  { key: "Rejected", label: "Rejected", color: "#dc2626" },
];

function resolveApproval(p: Project): ProjectApprovalStatus {
  if (p.approvalStatus) return p.approvalStatus;
  return p.status === "Rejected" ? "Rejected" : "Approved";
}

function toUsd(amount: number, currency?: "USD" | "AFN", exchangeRate?: number): number {
  const num = Number(amount) || 0;
  if (currency === "AFN") {
    const rate = Math.max(1, Number(exchangeRate) || 70);
    return Math.round((num / rate) * 100) / 100;
  }
  return num;
}

function formatCompactUsd(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) return `$${(amount / 1_000_000).toFixed(2)}M`;
  if (abs >= 100_000) return `$${Math.round(amount / 1_000)}k`;
  return `$${Math.round(amount).toLocaleString("en-US")}`;
}

function formatFullUsd(amount: number): string {
  return `$${Math.round(amount).toLocaleString("en-US")}`;
}

export function ProjectsOverviewAnalytics({
  projects,
  allocations,
  quotations,
  activeFilter,
  onSelectFilter,
}: {
  projects: Project[];
  allocations: ProjectResourceAllocation[];
  quotations: Quotation[];
  activeFilter: string;
  onSelectFilter: (status: string) => void;
}) {
  const [chartMode, setChartMode] = useState<"projects" | "category">("projects");

  const stats = useMemo(() => {
    let totalSellingUsd = 0;
    let approvedSellingUsd = 0;
    let totalCostUsd = 0;
    let totalActiveResources = 0;

    const approvalCounts: Record<ProjectApprovalStatus, number> = {
      Approved: 0,
      "Under Review": 0,
      "Changes Requested": 0,
      Draft: 0,
      Rejected: 0,
    };
    const approvalValueUsd: Record<ProjectApprovalStatus, number> = {
      Approved: 0,
      "Under Review": 0,
      "Changes Requested": 0,
      Draft: 0,
      Rejected: 0,
    };

    let inProgressCount = 0;
    let upcomingCount = 0;
    let completedCount = 0;

    const projectSeries: {
      id: string;
      label: string;
      fullName: string;
      selling: number;
      cost: number;
      count?: number;
      approval: ProjectApprovalStatus;
    }[] = [];

    const categoryMap = new Map<
      string,
      { label: string; fullName: string; selling: number; cost: number; count: number }
    >();

    for (const p of projects) {
      const stage = resolveApproval(p);
      approvalCounts[stage] = (approvalCounts[stage] ?? 0) + 1;

      const linkedQuote = quotations.find((q) => q.projectId === p.id);
      const rawSelling = p.sellingAmount ?? p.budget ?? linkedQuote?.amount ?? 0;
      const rawCost = p.resourceCosts ?? 0;
      const sellingUsd = toUsd(rawSelling, p.currency, p.exchangeRate);
      const costUsd = toUsd(rawCost, p.currency, p.exchangeRate);

      if (stage !== "Rejected") {
        totalSellingUsd += sellingUsd;
        totalCostUsd += costUsd;
      }
      if (stage === "Approved") {
        approvedSellingUsd += sellingUsd;
        const exec = p.progressStatus ?? p.status;
        if (exec === "In Progress") inProgressCount += 1;
        else if (exec === "Completed") completedCount += 1;
        else if (exec === "Upcoming") upcomingCount += 1;
      }

      approvalValueUsd[stage] = (approvalValueUsd[stage] ?? 0) + sellingUsd;

      const pAllocs = allocations.filter(
        (a) =>
          a.projectId === p.id &&
          a.bookingStatus !== "Released" &&
          a.bookingStatus !== "Cancelled",
      );
      totalActiveResources +=
        pAllocs.length > 0
          ? pAllocs.length
          : (p.assignedEmployees?.length ?? 0) +
            (p.selectedEquipment?.length ?? 0) +
            (p.services?.length ?? 0);

      const categoryName = p.category?.trim() || p.department?.trim() || "General";
      const existingCat = categoryMap.get(categoryName) ?? {
        label: categoryName,
        fullName: categoryName,
        selling: 0,
        cost: 0,
        count: 0,
      };
      existingCat.selling = Math.round(existingCat.selling + sellingUsd);
      existingCat.cost = Math.round(existingCat.cost + costUsd);
      existingCat.count += 1;
      categoryMap.set(categoryName, existingCat);

      const trimmedName =
        p.name.length > 16 ? `${p.name.slice(0, 15).trim()}…` : p.name;
      projectSeries.push({
        id: p.id,
        label: trimmedName,
        fullName: p.name,
        selling: Math.round(sellingUsd),
        cost: Math.round(costUsd),
        approval: stage,
      });
    }

    const marginPercent =
      totalSellingUsd > 0
        ? Math.round(((totalSellingUsd - totalCostUsd) / totalSellingUsd) * 100)
        : 0;
    const pendingQueueCount =
      approvalCounts["Under Review"] +
      approvalCounts["Changes Requested"] +
      approvalCounts.Draft;
    const approvalRate =
      projects.length > 0
        ? Math.round((approvalCounts.Approved / projects.length) * 100)
        : 0;

    const categorySeries = Array.from(categoryMap.values())
      .sort((a, b) => b.selling - a.selling)
      .slice(0, 6);

    const topProjectsSeries = [...projectSeries]
      .sort((a, b) => b.selling - a.selling)
      .slice(0, 6);

    const stageDistribution = APPROVAL_STAGES.map((stage) => ({
      key: stage.key,
      name: stage.label,
      value: approvalCounts[stage.key],
      sellingUsd: Math.round(approvalValueUsd[stage.key]),
      color: stage.color,
      pct:
        projects.length > 0
          ? Math.round((approvalCounts[stage.key] / projects.length) * 100)
          : 0,
    }));

    return {
      totalProjects: projects.length,
      totalSellingUsd,
      approvedSellingUsd,
      totalCostUsd,
      marginPercent,
      pendingQueueCount,
      approvalCounts,
      approvalRate,
      inProgressCount,
      upcomingCount,
      completedCount,
      totalActiveResources,
      categorySeries,
      topProjectsSeries,
      stageDistribution,
    };
  }, [projects, allocations, quotations]);

  const activeBarData: {
    label: string;
    fullName: string;
    selling: number;
    cost: number;
    count?: number;
  }[] = chartMode === "projects" ? stats.topProjectsSeries : stats.categorySeries;

  const nonZeroStages = stats.stageDistribution.filter((s) => s.value > 0);
  const pieData =
    nonZeroStages.length > 0
      ? nonZeroStages
      : [{ key: "Draft" as ProjectApprovalStatus, name: "No projects", value: 1, sellingUsd: 0, color: "#e2e8f0", pct: 0 }];

  return (
    <div className="pw-overview-shell">
      {/* ── KPI Strip ── */}
      <div className="pw-overview-kpis">
        <button
          type="button"
          className={`pw-kpi-card ${activeFilter === "All" ? "is-selected" : ""}`}
          onClick={() => onSelectFilter("All")}
        >
          <div className="pw-kpi-head">
            <span className="pw-kpi-label">Total Projects</span>
            <span className="pw-kpi-icon pw-kpi-icon-blue">
              <FolderKanban size={16} />
            </span>
          </div>
          <strong className="pw-kpi-value tabular-nums">{stats.totalProjects}</strong>
          <div className="pw-kpi-meta tabular-nums">
            <span>{stats.approvalCounts.Approved} Approved</span>
            <span aria-hidden="true">·</span>
            <span>{stats.approvalCounts["Under Review"]} In Review</span>
            <span aria-hidden="true">·</span>
            <span>{stats.totalActiveResources} Resources</span>
          </div>
        </button>

        <button
          type="button"
          className={`pw-kpi-card ${activeFilter === "Approved" ? "is-selected" : ""}`}
          onClick={() => onSelectFilter("Approved")}
        >
          <div className="pw-kpi-head">
            <span className="pw-kpi-label">Active Pipeline Value</span>
            <span className="pw-kpi-icon pw-kpi-icon-green">
              <CircleDollarSign size={16} />
            </span>
          </div>
          <strong className="pw-kpi-value tabular-nums">
            {formatFullUsd(stats.totalSellingUsd)}
          </strong>
          <div className="pw-kpi-meta tabular-nums">
            <span>{formatCompactUsd(stats.approvedSellingUsd)} Approved</span>
            <span aria-hidden="true">·</span>
            <span>{stats.marginPercent}% Est. Margin</span>
          </div>
        </button>

        <button
          type="button"
          className={`pw-kpi-card ${activeFilter === "Under Review" ? "is-selected" : ""}`}
          onClick={() => onSelectFilter("Under Review")}
        >
          <div className="pw-kpi-head">
            <span className="pw-kpi-label">Pending Approval Queue</span>
            <span className="pw-kpi-icon pw-kpi-icon-amber">
              <Clock3 size={16} />
            </span>
          </div>
          <strong className="pw-kpi-value tabular-nums">{stats.pendingQueueCount}</strong>
          <div className="pw-kpi-meta tabular-nums">
            <span>{stats.approvalCounts["Under Review"]} Under Review</span>
            <span aria-hidden="true">·</span>
            <span>{stats.approvalCounts["Changes Requested"]} Changes</span>
            <span aria-hidden="true">·</span>
            <span>{stats.approvalCounts.Draft} Draft</span>
          </div>
        </button>

        <div className="pw-kpi-card pw-kpi-card-static">
          <div className="pw-kpi-head">
            <span className="pw-kpi-label">Delivery &amp; Execution</span>
            <span className="pw-kpi-icon pw-kpi-icon-indigo">
              <Clapperboard size={16} />
            </span>
          </div>
          <strong className="pw-kpi-value tabular-nums">
            {stats.inProgressCount + stats.upcomingCount}
          </strong>
          <div className="pw-kpi-meta tabular-nums">
            <span>{stats.inProgressCount} In Progress</span>
            <span aria-hidden="true">·</span>
            <span>{stats.upcomingCount} Upcoming</span>
            <span aria-hidden="true">·</span>
            <span>{stats.completedCount} Completed</span>
          </div>
        </div>
      </div>

      {/* ── Analytics Charts ── */}
      <div className="pw-overview-charts">
        <article className="pw-chart-card">
          <div className="pw-chart-head">
            <div>
              <h3>Quotation Value vs. Resource Cost</h3>
              <p>
                {chartMode === "projects"
                  ? "Top projects ranked by client selling value (USD equivalent)."
                  : "Portfolio selling and resource costs grouped by production category."}
              </p>
            </div>
            <div className="pw-chart-toggle" role="tablist" aria-label="Chart grouping">
              <button
                type="button"
                role="tab"
                aria-selected={chartMode === "projects"}
                className={chartMode === "projects" ? "is-active" : ""}
                onClick={() => setChartMode("projects")}
              >
                By Project
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={chartMode === "category"}
                className={chartMode === "category" ? "is-active" : ""}
                onClick={() => setChartMode("category")}
              >
                By Category
              </button>
            </div>
          </div>

          <div className="pw-chart-body">
            {activeBarData.length > 0 ? (
              <ResponsiveContainer width="100%" height={230}>
                <BarChart
                  data={activeBarData}
                  margin={{ top: 8, right: 12, left: 0, bottom: 2 }}
                  barGap={4}
                >
                  <CartesianGrid
                    vertical={false}
                    stroke="#eef2f6"
                    strokeDasharray="3 3"
                  />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    interval={0}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={54}
                    tickFormatter={(v: number) => formatCompactUsd(v)}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                  />
                  <Tooltip
                    cursor={{ fill: "#f8fafc" }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0]?.payload as {
                        fullName?: string;
                        name?: string;
                        selling: number;
                        cost: number;
                        count?: number;
                      };
                      const margin =
                        row.selling > 0
                          ? Math.round(((row.selling - row.cost) / row.selling) * 100)
                          : 0;
                      return (
                        <div className="pw-chart-tooltip">
                          <strong>{row.fullName ?? row.name}</strong>
                          {typeof row.count === "number" && (
                            <span className="pw-tooltip-sub">{row.count} projects</span>
                          )}
                          <div className="pw-tooltip-row">
                            <span>Client Selling</span>
                            <strong className="tabular-nums">{formatFullUsd(row.selling)}</strong>
                          </div>
                          <div className="pw-tooltip-row">
                            <span>Resource Cost</span>
                            <strong className="tabular-nums">{formatFullUsd(row.cost)}</strong>
                          </div>
                          <div className="pw-tooltip-row">
                            <span>Est. Margin</span>
                            <strong className="tabular-nums">{margin}%</strong>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="selling"
                    name="Client Selling"
                    fill="#2563eb"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={32}
                  />
                  <Bar
                    dataKey="cost"
                    name="Resource Cost"
                    fill="#cbd5e1"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={32}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="pw-chart-empty">
                No project financial records available yet.
              </div>
            )}
          </div>

          <div className="pw-chart-foot">
            <span className="pw-legend-item">
              <i style={{ background: "#2563eb" }} /> Client Selling ({formatCompactUsd(stats.totalSellingUsd)})
            </span>
            <span className="pw-legend-item">
              <i style={{ background: "#cbd5e1" }} /> Resource Cost ({formatCompactUsd(stats.totalCostUsd)})
            </span>
            <span className="pw-chart-foot-note tabular-nums">
              {stats.marginPercent}% portfolio margin
            </span>
          </div>
        </article>

        <article className="pw-chart-card">
          <div className="pw-chart-head">
            <div>
              <h3>Approval Status Breakdown</h3>
              <p>Click a stage to filter the project directory below.</p>
            </div>
            <span className="pw-chart-rate tabular-nums">
              {stats.approvalRate}% Approved
            </span>
          </div>

          <div className="pw-donut-layout">
            <div className="pw-donut-wrap">
              <ResponsiveContainer width="100%" height={205}>
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={80}
                    paddingAngle={nonZeroStages.length > 1 ? 3 : 0}
                    strokeWidth={0}
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length || nonZeroStages.length === 0) {
                        return null;
                      }
                      const row = payload[0]?.payload as {
                        name: string;
                        value: number;
                        pct: number;
                        sellingUsd: number;
                      };
                      return (
                        <div className="pw-chart-tooltip">
                          <strong>{row.name}</strong>
                          <div className="pw-tooltip-row">
                            <span>Projects</span>
                            <strong className="tabular-nums">
                              {row.value} ({row.pct}%)
                            </strong>
                          </div>
                          <div className="pw-tooltip-row">
                            <span>Value</span>
                            <strong className="tabular-nums">
                              {formatFullUsd(row.sellingUsd)}
                            </strong>
                          </div>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pw-donut-center" aria-hidden="true">
                <strong className="tabular-nums">{stats.totalProjects}</strong>
                <span>Projects</span>
              </div>
            </div>

            <div className="pw-stage-list">
              {stats.stageDistribution.map((stage) => {
                const isSelected = activeFilter === stage.key;
                return (
                  <button
                    key={stage.key}
                    type="button"
                    className={`pw-stage-row ${isSelected ? "is-selected" : ""}`}
                    onClick={() =>
                      onSelectFilter(isSelected ? "All" : stage.key)
                    }
                  >
                    <span className="pw-stage-name">
                      <i style={{ background: stage.color }} />
                      {stage.name}
                    </span>
                    <span className="pw-stage-metrics tabular-nums">
                      <strong>{stage.value}</strong>
                      <span>{formatCompactUsd(stage.sellingUsd)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
