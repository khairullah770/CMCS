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
import { BarChart3, CalendarRange, Clock3, TrendingUp } from "lucide-react";
import { parseDate } from "../../lib/dummy-data/mock-data";

export type FlattenedAttendanceRecord = {
  date: string;
  status: "Present" | "Absent" | "Late";
  time: string;
  employee: string;
  department: string;
  completedProjects: number;
};

type AnalyticsGrain = "daily" | "weekly";

const STATUS_COLORS = {
  Present: "#15803d",
  Late: "#d97706",
  Absent: "#dc2626",
} as const;

function parseTimeToMinutes(value: string): number | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const period = match[3].toUpperCase();
  if (period === "PM" && hours !== 12) hours += 12;
  if (period === "AM" && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function formatMinutesAsTime(totalMinutes: number): string {
  const rounded = Math.round(totalMinutes);
  const hours24 = Math.floor(rounded / 60) % 24;
  const minutes = rounded % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, "0")}:${String(minutes).padStart(2, "0")} ${period}`;
}

function formatShortDay(isoDate: string): string {
  return parseDate(isoDate).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
  });
}

function formatWeekdayDay(isoDate: string): string {
  return parseDate(isoDate).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
}

function getWeekStartKey(isoDate: string): string {
  const date = parseDate(isoDate);
  const day = date.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(date);
  monday.setDate(date.getDate() + diffToMonday);
  const year = monday.getFullYear();
  const month = String(monday.getMonth() + 1).padStart(2, "0");
  const dom = String(monday.getDate()).padStart(2, "0");
  return `${year}-${month}-${dom}`;
}

export function AttendanceAnalytics({
  records,
  allTrackedRecords,
  from,
  to,
}: {
  records: FlattenedAttendanceRecord[];
  allTrackedRecords: FlattenedAttendanceRecord[];
  from: string;
  to: string;
}) {
  const [grain, setGrain] = useState<AnalyticsGrain>("daily");

  const sourceRecords = records;

  const dailySeries = useMemo(() => {
    const grouped = new Map<
      string,
      {
        date: string;
        label: string;
        fullLabel: string;
        Present: number;
        Late: number;
        Absent: number;
        total: number;
      }
    >();

    for (const record of sourceRecords) {
      const existing = grouped.get(record.date) ?? {
        date: record.date,
        label: formatShortDay(record.date),
        fullLabel: formatWeekdayDay(record.date),
        Present: 0,
        Late: 0,
        Absent: 0,
        total: 0,
      };
      existing[record.status] += 1;
      existing.total += 1;
      grouped.set(record.date, existing);
    }

    return Array.from(grouped.values()).sort((a, b) =>
      a.date.localeCompare(b.date),
    );
  }, [sourceRecords]);

  const weeklySeries = useMemo(() => {
    const grouped = new Map<
      string,
      {
        weekStart: string;
        label: string;
        Present: number;
        Late: number;
        Absent: number;
        total: number;
        days: Set<string>;
      }
    >();

    for (const record of sourceRecords) {
      const weekKey = getWeekStartKey(record.date);
      const existing = grouped.get(weekKey) ?? {
        weekStart: weekKey,
        label: `Wk ${formatShortDay(weekKey)}`,
        Present: 0,
        Late: 0,
        Absent: 0,
        total: 0,
        days: new Set<string>(),
      };
      existing[record.status] += 1;
      existing.total += 1;
      existing.days.add(record.date);
      grouped.set(weekKey, existing);
    }

    return Array.from(grouped.values())
      .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
      .map((item) => ({
        label: item.label,
        fullLabel: `${item.label} (${item.days.size} tracked day${item.days.size === 1 ? "" : "s"})`,
        Present: item.Present,
        Late: item.Late,
        Absent: item.Absent,
        total: item.total,
      }));
  }, [sourceRecords]);

  const distribution = useMemo(() => {
    const present = sourceRecords.filter((r) => r.status === "Present").length;
    const late = sourceRecords.filter((r) => r.status === "Late").length;
    const absent = sourceRecords.filter((r) => r.status === "Absent").length;
    const total = sourceRecords.length;

    return {
      total,
      present,
      late,
      absent,
      attendedRate: total ? Math.round(((present + late) / total) * 100) : 0,
      onTimeRate: total ? Math.round((present / total) * 100) : 0,
      items: [
        {
          name: "Present",
          value: present,
          color: STATUS_COLORS.Present,
          pct: total ? Math.round((present / total) * 100) : 0,
        },
        {
          name: "Late",
          value: late,
          color: STATUS_COLORS.Late,
          pct: total ? Math.round((late / total) * 100) : 0,
        },
        {
          name: "Absent",
          value: absent,
          color: STATUS_COLORS.Absent,
          pct: total ? Math.round((absent / total) * 100) : 0,
        },
      ],
    };
  }, [sourceRecords]);

  const insights = useMemo(() => {
    const validMinutes = sourceRecords
      .map((r) => parseTimeToMinutes(r.time))
      .filter((m): m is number => m !== null);
    const avgCheckIn = validMinutes.length
      ? formatMinutesAsTime(
          validMinutes.reduce((sum, m) => sum + m, 0) / validMinutes.length,
        )
      : "—";

    const bestDay = dailySeries.reduce<(typeof dailySeries)[number] | null>(
      (best, day) => {
        const dayRate = day.total ? day.Present / day.total : 0;
        const bestRate = best && best.total ? best.Present / best.total : -1;
        if (dayRate > bestRate) return day;
        if (dayRate === bestRate && best && day.Present > best.Present) return day;
        return best;
      },
      null,
    );

    const attentionDay = dailySeries.reduce<(typeof dailySeries)[number] | null>(
      (worst, day) => {
        const issues = day.Absent + day.Late;
        const worstIssues = worst ? worst.Absent + worst.Late : -1;
        return issues > worstIssues ? day : worst;
      },
      null,
    );

    const latestRecordedDate = allTrackedRecords.reduce(
      (latest, item) => (item.date > latest ? item.date : latest),
      "",
    );

    return {
      avgCheckIn,
      bestDay,
      attentionDay,
      latestRecordedDate,
      trackedDaysCount: dailySeries.length,
    };
  }, [sourceRecords, dailySeries, allTrackedRecords]);

  const chartData = grain === "daily" ? dailySeries : weeklySeries;

  return (
    <section className="emp-analytics-grid" aria-label="Attendance analytics">
      <article className="panel emp-analytics-trend">
        <div className="panel-heading emp-panel-head-row">
          <div>
            <h2>Attendance trend</h2>
            <p>
              {grain === "daily"
                ? `Daily Present, Late, and Absent counts (${formatShortDay(from)} – ${formatShortDay(to)}).`
                : "Weekly aggregated attendance breakdown across the active range."}
            </p>
          </div>
          <div
            className="emp-segmented"
            role="tablist"
            aria-label="Attendance chart timeframe"
          >
            <button
              type="button"
              role="tab"
              aria-selected={grain === "daily"}
              className={grain === "daily" ? "is-active" : ""}
              onClick={() => setGrain("daily")}
            >
              Daily
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={grain === "weekly"}
              className={grain === "weekly" ? "is-active" : ""}
              onClick={() => setGrain("weekly")}
            >
              Weekly
            </button>
          </div>
        </div>

        {chartData.length ? (
          <div className="emp-chart-box">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                barCategoryGap="24%"
              >
                <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748b", fontSize: 12 }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748b", fontSize: 12 }}
                />
                <Tooltip
                  cursor={{ fill: "#f1f5f9" }}
                  formatter={(value, name) => [`${value} check-in(s)`, String(name)]}
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.fullLabel ?? ""
                  }
                />
                <Bar
                  dataKey="Present"
                  stackId="attendance"
                  fill={STATUS_COLORS.Present}
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="Late"
                  stackId="attendance"
                  fill={STATUS_COLORS.Late}
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="Absent"
                  stackId="attendance"
                  fill={STATUS_COLORS.Absent}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="emp-chart-empty">
            <BarChart3 size={24} />
            <p>No attendance entries match the selected filters.</p>
          </div>
        )}

        <div className="emp-insight-strip">
          <div className="emp-insight-item">
            <span className="emp-insight-label">
              <Clock3 size={13} /> Avg check-in
            </span>
            <strong>{insights.avgCheckIn}</strong>
          </div>
          <div className="emp-insight-item">
            <span className="emp-insight-label">
              <TrendingUp size={13} /> Highest on-time day
            </span>
            <strong>
              {insights.bestDay
                ? `${insights.bestDay.label} · ${Math.round((insights.bestDay.Present / insights.bestDay.total) * 100)}%`
                : "—"}
            </strong>
          </div>
          <div className="emp-insight-item">
            <span className="emp-insight-label">
              <CalendarRange size={13} /> Most exceptions
            </span>
            <strong>
              {insights.attentionDay &&
              insights.attentionDay.Absent + insights.attentionDay.Late > 0
                ? `${insights.attentionDay.label} · ${insights.attentionDay.Absent + insights.attentionDay.Late} flagged`
                : "None in range"}
            </strong>
          </div>
        </div>
      </article>

      <article className="panel emp-analytics-distribution">
        <div className="panel-heading">
          <div>
            <h2>Status distribution</h2>
            <p>
              Share of {distribution.total} record{distribution.total === 1 ? "" : "s"} across Present, Late, and Absent.
            </p>
          </div>
        </div>

        {distribution.total ? (
          <>
            <div className="emp-donut-wrap">
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={distribution.items.filter((item) => item.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={82}
                    paddingAngle={2}
                    strokeWidth={0}
                  >
                    {distribution.items
                      .filter((item) => item.value > 0)
                      .map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                  </Pie>
                  <Tooltip
                    formatter={(value, name) => [
                      `${value} record(s)`,
                      String(name),
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="emp-donut-center" aria-hidden="true">
                <strong>{distribution.attendedRate}%</strong>
                <span>Attended</span>
              </div>
            </div>

            <div className="emp-distribution-list">
              {distribution.items.map((item) => (
                <div className="emp-distribution-row" key={item.name}>
                  <div className="emp-distribution-meta">
                    <span
                      className="emp-color-swatch"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="emp-distribution-name">{item.name}</span>
                  </div>
                  <div className="emp-distribution-bar-track" aria-hidden="true">
                    <div
                      className="emp-distribution-bar-fill"
                      style={{
                        width: `${item.pct}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                  <div className="emp-distribution-values">
                    <strong>{item.value}</strong>
                    <span>{item.pct}%</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="emp-chart-empty">
            <BarChart3 size={24} />
            <p>No distribution data for the active filter selection.</p>
          </div>
        )}
      </article>
    </section>
  );
}
