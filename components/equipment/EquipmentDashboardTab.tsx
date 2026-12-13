"use client";

import { useMemo } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  Download,
  Package,
  ShieldCheck,
  Truck,
  Wrench,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useEquipmentWorkspace } from "../../lib/context/EquipmentContext";
import {
  escapeCsvCell,
  formatCurrency,
  getAvailableUnitsForDate,
} from "../../lib/equipment-logic";

export type EquipmentTabKey =
  | "dashboard"
  | "internal"
  | "external"
  | "bookings"
  | "categories-kits"
  | "maintenance";

export function EquipmentDashboardTab({
  onNavigateTab,
}: {
  onNavigateTab: (tab: EquipmentTabKey) => void;
}) {
  const { state } = useEquipmentWorkspace();
  const today = new Date().toISOString().slice(0, 10);

  const metrics = useMemo(() => {
    const totalItems = state.internalEquipment.length;
    const totalUnits = state.internalEquipment.reduce((sum, i) => sum + i.quantity, 0);
    const totalAssetValue = state.internalEquipment.reduce(
      (sum, i) => sum + Number(i.initialValue || 0) * i.quantity,
      0,
    );

    const statusCounts = {
      Available: state.internalEquipment.filter((i) => i.status === "Available").length,
      Booked: state.internalEquipment.filter((i) => i.status === "Booked").length,
      "Under Maintenance": state.internalEquipment.filter(
        (i) => i.status === "Under Maintenance",
      ).length,
      Lost: state.internalEquipment.filter((i) => i.status === "Lost").length,
    };

    const availableUnitsNow = state.internalEquipment.reduce((sum, item) => {
      return sum + getAvailableUnitsForDate(item, state.bookings, state.kits, today).availableUnits;
    }, 0);

    const activeRentals = state.externalRentals.filter((r) => !r.actualReturnDate);
    const totalExternalExpense = state.externalRentals.reduce(
      (sum, r) => sum + r.totalRentalExpense,
      0,
    );
    const outstandingSupplierBalance = state.externalRentals.reduce(
      (sum, r) => sum + r.remainingBalance,
      0,
    );
    const heldSecurityDeposits = state.externalRentals
      .filter((r) => r.securityDepositStatus === "Held")
      .reduce((sum, r) => sum + r.securityDeposit, 0);

    const activeBookings = state.bookings.filter(
      (b) => b.status === "Booked" || b.status === "Collected" || b.status === "In Use",
    );

    const openMaintenance = state.maintenanceLogs.filter((m) => m.status !== "Completed");
    const maintenanceSpend = state.maintenanceLogs.reduce((sum, m) => sum + m.cost, 0);

    return {
      totalItems,
      totalUnits,
      availableUnitsNow,
      totalAssetValue,
      statusCounts,
      activeRentalsCount: activeRentals.length,
      totalExternalExpense,
      outstandingSupplierBalance,
      heldSecurityDeposits,
      activeBookingsCount: activeBookings.length,
      openMaintenanceCount: openMaintenance.length,
      maintenanceSpend,
    };
  }, [
    state.bookings,
    state.externalRentals,
    state.internalEquipment,
    state.kits,
    state.maintenanceLogs,
    today,
  ]);

  const internalStatusChartData = useMemo(() => {
    return [
      {
        status: "Available",
        Assets: metrics.statusCounts.Available,
        Units: state.internalEquipment
          .filter((i) => i.status === "Available")
          .reduce((s, i) => s + i.quantity, 0),
      },
      {
        status: "Booked",
        Assets: metrics.statusCounts.Booked,
        Units: state.internalEquipment
          .filter((i) => i.status === "Booked")
          .reduce((s, i) => s + i.quantity, 0),
      },
      {
        status: "Maintenance",
        Assets: metrics.statusCounts["Under Maintenance"],
        Units: state.internalEquipment
          .filter((i) => i.status === "Under Maintenance")
          .reduce((s, i) => s + i.quantity, 0),
      },
      {
        status: "Lost",
        Assets: metrics.statusCounts.Lost,
        Units: state.internalEquipment
          .filter((i) => i.status === "Lost")
          .reduce((s, i) => s + i.quantity, 0),
      },
    ];
  }, [metrics.statusCounts, state.internalEquipment]);

  const supplierBalanceData = useMemo(() => {
    return state.suppliers
      .map((sup) => {
        const rentals = state.externalRentals.filter((r) => r.supplierId === sup.id);
        const totalExpense = rentals.reduce((s, r) => s + r.totalRentalExpense, 0);
        const paid = rentals.reduce((s, r) => s + r.amountPaid, 0);
        const balance = rentals.reduce((s, r) => s + r.remainingBalance, 0);
        const heldDeposit = rentals
          .filter((r) => r.securityDepositStatus === "Held")
          .reduce((s, r) => s + r.securityDeposit, 0);
        return {
          supplierId: sup.id,
          supplierName: sup.name,
          rentalCount: rentals.length,
          totalExpense,
          paid,
          balance,
          heldDeposit,
        };
      })
      .filter((row) => row.rentalCount > 0)
      .sort((a, b) => b.balance - a.balance);
  }, [state.externalRentals, state.suppliers]);

  const upcomingReturns = useMemo(() => {
    const rentalReturns = state.externalRentals
      .filter((r) => !r.actualReturnDate)
      .map((r) => ({
        id: r.id,
        code: r.code,
        source: "External Rental" as const,
        label: `${r.equipmentName} (${r.supplierName})`,
        project: r.projectName,
        dueDate: r.expectedReturnDate,
        quantity: r.quantity,
      }));
    const internalReturns = state.bookings
      .filter(
        (b) =>
          b.allocationType !== "External" &&
          (b.status === "Booked" || b.status === "Collected" || b.status === "In Use"),
      )
      .map((b) => ({
        id: b.id,
        code: b.code,
        source: b.allocationType === "Kit" ? ("Rate Card" as const) : ("Internal Asset" as const),
        label: b.itemLabel,
        project: b.projectName,
        dueDate: b.returnDate,
        quantity: b.quantity,
      }));
    return [...rentalReturns, ...internalReturns].sort((a, b) =>
      a.dueDate.localeCompare(b.dueDate),
    );
  }, [state.bookings, state.externalRentals]);

  function exportSummaryReport() {
    const header = [
      "Record Type",
      "Code",
      "Name / Description",
      "Type / Details",
      "Quantity",
      "Status",
      "Project / Supplier",
      "Financial / Value (USD)",
      "Notes",
    ];
    const rows = [
      ...state.internalEquipment.map((item) => [
        "Internal Equipment",
        item.code,
        item.name,
        item.obVanDetails
          ? "OB Van"
          : [item.brand, item.model].filter(Boolean).join(" ") || "Internal Asset",
        item.quantity,
        item.status,
        item.company,
        item.initialValue,
        item.notes,
      ]),
      ...state.externalRentals.map((r) => [
        "External Rental",
        r.code,
        r.equipmentName,
        r.brandModel || "External Rental",
        r.quantity,
        r.paymentStatus,
        `${r.projectName} | ${r.supplierName}`,
        r.totalRentalExpense,
        `Paid: $${r.amountPaid} | Balance: $${r.remainingBalance} | Deposit ($${r.securityDeposit}): ${r.securityDepositStatus}`,
      ]),
      ...state.maintenanceLogs.map((m) => [
        "Maintenance",
        m.code,
        `${m.equipmentName} - ${m.issueTitle}`,
        m.maintenanceType,
        1,
        m.status,
        m.vendorOrTechnician,
        m.cost,
        m.notes,
      ]),
    ];

    const csv = [header, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `cmcs-equipment-erp-report-${today}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="eqp-dashboard-stack">
      <div className="eqp-kpi-grid">
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Internal Inventory</span>
            <span className="eqp-kpi-icon eqp-icon-blue">
              <Package size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{metrics.totalItems}</div>
          <div className="eqp-kpi-sub">
            {metrics.availableUnitsNow} of {metrics.totalUnits} units free ·{" "}
            {formatCurrency(metrics.totalAssetValue)}
          </div>
        </div>

        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Ready for Dispatch</span>
            <span className="eqp-kpi-icon eqp-icon-green">
              <CheckCircle2 size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{metrics.statusCounts.Available}</div>
          <div className="eqp-kpi-sub">
            {metrics.statusCounts.Booked} Booked · {metrics.statusCounts["Under Maintenance"]} Repair ·{" "}
            {metrics.statusCounts.Lost} Lost
          </div>
        </div>

        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Active Allocations</span>
            <span className="eqp-kpi-icon eqp-icon-amber">
              <CalendarClock size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">
            {metrics.activeBookingsCount + metrics.activeRentalsCount}
          </div>
          <div className="eqp-kpi-sub">
            {metrics.activeBookingsCount} internal · {metrics.activeRentalsCount} external ·{" "}
            {upcomingReturns.length} return{upcomingReturns.length === 1 ? "" : "s"} due
          </div>
        </div>

        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Supplier Balances</span>
            <span className="eqp-kpi-icon eqp-icon-slate">
              <CircleDollarSign size={18} />
            </span>
          </div>
          <div className="eqp-kpi-value">
            {formatCurrency(metrics.outstandingSupplierBalance)}
          </div>
          <div className="eqp-kpi-sub">
            Expense {formatCurrency(metrics.totalExternalExpense)} · Deposits{" "}
            {formatCurrency(metrics.heldSecurityDeposits)}
          </div>
        </div>
      </div>

      <div className="eqp-charts-grid">
        <section className="panel eqp-panel-card">
          <div className="eqp-panel-header">
            <div>
              <h3>Internal Equipment Availability & Status</h3>
              <p>Company-owned assets and physical unit counts by operational status</p>
            </div>
            <button
              type="button"
              className="eqp-link-btn"
              onClick={() => onNavigateTab("internal")}
            >
              Open inventory
            </button>
          </div>
          <div className="eqp-chart-box">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={internalStatusChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="status" tick={{ fill: "#64748b", fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: "#64748b", fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Assets" fill="#2563eb" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Units" fill="#15803d" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="panel eqp-panel-card">
          <div className="eqp-panel-header">
            <div>
              <h3>Supplier Rental Expenses vs Paid</h3>
              <p>Refundable security deposits are tracked separately from rental expenses</p>
            </div>
            <button
              type="button"
              className="eqp-link-btn"
              onClick={() => onNavigateTab("external")}
            >
              Open suppliers
            </button>
          </div>
          <div className="eqp-chart-box">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={supplierBalanceData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="supplierName"
                  tick={{ fill: "#64748b", fontSize: 10 }}
                  tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 13)}…` : v)}
                />
                <YAxis tick={{ fill: "#64748b", fontSize: 11 }} />
                <Tooltip formatter={(val) => formatCurrency(Number(val || 0))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="paid" name="Paid" fill="#15803d" radius={[3, 3, 0, 0]} />
                <Bar dataKey="balance" name="Remaining Balance" fill="#d97706" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="eqp-feeds-grid">
        <section className="panel eqp-panel-card">
          <div className="eqp-panel-header">
            <div>
              <h3>Upcoming Returns Schedule</h3>
              <p>Active internal bookings & external rentals pending return</p>
            </div>
            <button
              type="button"
              className="eqp-link-btn"
              onClick={() => onNavigateTab("bookings")}
            >
              Manage bookings
            </button>
          </div>
          {upcomingReturns.length === 0 ? (
            <div className="eqp-empty-mini">No active returns pending.</div>
          ) : (
            <div className="eqp-feed-list">
              {upcomingReturns.slice(0, 6).map((row) => (
                <div className="eqp-feed-row" key={row.id}>
                  <div>
                    <div className="eqp-feed-title">
                      <span className="eqp-code-mono">{row.code}</span>
                      <strong>{row.label}</strong>
                    </div>
                    <small>
                      {row.source} · {row.project} · Qty {row.quantity}
                    </small>
                  </div>
                  <div className="eqp-feed-right">
                    <span className="eqp-date-chip">Return {row.dueDate}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel eqp-panel-card">
          <div className="eqp-panel-header">
            <div>
              <h3>Outstanding Supplier Ledger & Security Deposits</h3>
              <p>Live rental payables separate from held refundable deposits</p>
            </div>
            <button
              type="button"
              className="secondary-button eqp-compact-btn"
              onClick={exportSummaryReport}
            >
              <Download size={14} /> Full ERP CSV
            </button>
          </div>
          <div className="eqp-feed-list">
            {supplierBalanceData.map((sup) => (
              <div className="eqp-feed-row" key={sup.supplierId}>
                <div>
                  <div className="eqp-feed-title">
                    <Truck size={14} />
                    <strong>{sup.supplierName}</strong>
                  </div>
                  <small>
                    {sup.rentalCount} rental(s) · Total Expense {formatCurrency(sup.totalExpense)}
                    {sup.heldDeposit > 0 ? ` · Deposit Held: ${formatCurrency(sup.heldDeposit)}` : ""}
                  </small>
                </div>
                <div className="eqp-feed-right">
                  <strong className={sup.balance > 0 ? "eqp-text-amber" : "eqp-text-green"}>
                    {sup.balance > 0 ? `${formatCurrency(sup.balance)} due` : "Settled"}
                  </strong>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="panel eqp-panel-card">
          <div className="eqp-panel-header">
            <div>
              <h3>Maintenance & Repair Queue</h3>
              <p>
                {metrics.openMaintenanceCount} active issue(s) · Total repair spend{" "}
                {formatCurrency(metrics.maintenanceSpend)}
              </p>
            </div>
            <button
              type="button"
              className="eqp-link-btn"
              onClick={() => onNavigateTab("maintenance")}
            >
              Service logs
            </button>
          </div>
          <div className="eqp-feed-list">
            {state.maintenanceLogs.slice(0, 5).map((mnt) => (
              <div className="eqp-feed-row" key={mnt.id}>
                <div>
                  <div className="eqp-feed-title">
                    {mnt.status === "Completed" ? (
                      <ShieldCheck size={14} className="eqp-text-green" />
                    ) : (
                      <Wrench size={14} className="eqp-text-amber" />
                    )}
                    <strong>{mnt.equipmentName}</strong>
                  </div>
                  <small>
                    {mnt.issueTitle} · {mnt.serviceDate} · {formatCurrency(mnt.cost)}
                  </small>
                </div>
                <div className="eqp-feed-right">
                  <span
                    className={`eqp-status-badge ${
                      mnt.status === "Completed"
                        ? "is-available"
                        : mnt.status === "In Progress"
                        ? "is-maintenance"
                        : "is-booked"
                    }`}
                  >
                    {mnt.status}
                  </span>
                </div>
              </div>
            ))}
            {state.maintenanceLogs.length === 0 && (
              <div className="eqp-empty-mini">
                <AlertTriangle size={16} /> No maintenance records logged yet.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
