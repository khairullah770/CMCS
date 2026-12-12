"use client";

import { useMemo, useState } from "react";
import {
  Building2,
  CreditCard,
  Download,
  Eye,
  Package,
  Plus,
  Search,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { Project } from "../../lib/types";
import { PageHeader } from "../common/PageHeader";
import { useEquipmentWorkspace } from "../../lib/context/EquipmentContext";
import { escapeCsvCell, formatCurrency, summarizeSupplierBalances } from "../../lib/equipment-logic";
import { RentalDetailAndPaymentsModal } from "../equipment/ExternalRentalsTab";

function paymentBadgeClass(status: "Paid" | "Unpaid" | "Partially Paid") {
  if (status === "Paid") return "is-available";
  if (status === "Partially Paid") return "is-maintenance";
  return "is-lost";
}

export function EquipmentRentalPage({
  projects,
  onNotify,
}: {
  projects: Project[];
  onNotify: (message: string) => void;
}) {
  const { state, canManageFinancePayments } = useEquipmentWorkspace();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [supplierFilter, setSupplierFilter] = useState("All");
  const [projectFilter, setProjectFilter] = useState("All");
  const [detailRentalId, setDetailRentalId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const totalExpense = state.externalRentals.reduce(
      (sum, r) => sum + r.totalRentalExpense,
      0,
    );
    const totalPaid = state.externalRentals.reduce((sum, r) => sum + r.amountPaid, 0);
    const totalRemaining = state.externalRentals.reduce(
      (sum, r) => sum + r.remainingBalance,
      0,
    );
    const heldDeposits = state.externalRentals
      .filter((r) => r.securityDepositStatus === "Held")
      .reduce((sum, r) => sum + r.securityDeposit, 0);
    const unpaidCount = state.externalRentals.filter(
      (r) => r.paymentStatus !== "Paid",
    ).length;

    return {
      totalExpense,
      totalPaid,
      totalRemaining,
      heldDeposits,
      unpaidCount,
    };
  }, [state.externalRentals]);

  const filteredRentals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.externalRentals.filter((r) => {
      const matchSearch =
        !q ||
        r.code.toLowerCase().includes(q) ||
        r.equipmentName.toLowerCase().includes(q) ||
        r.supplierName.toLowerCase().includes(q) ||
        r.projectName.toLowerCase().includes(q);
      const matchStatus = statusFilter === "All" || r.paymentStatus === statusFilter;
      const matchSupplier =
        supplierFilter === "All" || r.supplierId === supplierFilter;
      const matchProject = projectFilter === "All" || r.projectId === projectFilter;
      return matchSearch && matchStatus && matchSupplier && matchProject;
    });
  }, [projectFilter, search, state.externalRentals, statusFilter, supplierFilter]);

  function exportFinanceRentalReport() {
    const headers = [
      "Rental Code",
      "Supplier",
      "Project",
      "Equipment",
      "Days",
      "Qty",
      "Daily Rate",
      "Base Cost",
      "Additional Charges",
      "Total Rental Expense",
      "Amount Paid",
      "Remaining Balance",
      "Payment Status",
      "Security Deposit (Separate)",
      "Deposit Status",
    ];
    const rows = filteredRentals.map((r) => [
      r.code,
      r.supplierName,
      r.projectName,
      r.equipmentName,
      r.durationDays,
      r.quantity,
      r.dailyRate,
      r.baseRentalCost,
      r.additionalCharges,
      r.totalRentalExpense,
      r.amountPaid,
      r.remainingBalance,
      r.paymentStatus,
      r.securityDeposit,
      r.securityDepositStatus,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cmcs-rental-finance-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("Exported external rental finance ledger.");
  }

  return (
    <section className="page-section eqp-workspace">
      <PageHeader
        eyebrow="FINANCE / EXTERNAL RENTALS"
        title="Equipment Rental Payments & Supplier Balances"
        copy="Settle external equipment rentals, track multiple partial payments, manage separate refundable deposits, and connect expenses to CMCS projects."
      />

      <div className="eqp-kpi-grid">
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-icon eqp-icon-blue">
              <Package size={17} />
            </span>
            <span className="eqp-kpi-label">Total Rental Expenses</span>
          </div>
          <div className="eqp-kpi-value">{formatCurrency(stats.totalExpense)}</div>
          <div className="eqp-kpi-sub">
            Across {state.externalRentals.length} transactions (excludes refundable deposits)
          </div>
        </div>

        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-icon eqp-icon-green">
              <CreditCard size={17} />
            </span>
            <span className="eqp-kpi-label">Rental Payments Settled</span>
          </div>
          <div className="eqp-kpi-value">{formatCurrency(stats.totalPaid)}</div>
          <div className="eqp-kpi-sub">Linked directly to Finance project expense records</div>
        </div>

        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-icon eqp-icon-amber">
              <TrendingUp size={17} />
            </span>
            <span className="eqp-kpi-label">Outstanding Supplier Balance</span>
          </div>
          <div className="eqp-kpi-value">{formatCurrency(stats.totalRemaining)}</div>
          <div className="eqp-kpi-sub">{stats.unpaidCount} rental(s) awaiting payment</div>
        </div>

        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-icon eqp-icon-slate">
              <ShieldCheck size={17} />
            </span>
            <span className="eqp-kpi-label">Held Security Deposits</span>
          </div>
          <div className="eqp-kpi-value">{formatCurrency(stats.heldDeposits)}</div>
          <div className="eqp-kpi-sub">Refundable balances kept separate from expenses</div>
        </div>
      </div>

      {/* Supplier Balances Strip */}
      <div className="panel eqp-panel-card">
        <div className="eqp-panel-header">
          <div>
            <h3>Supplier-Wise Balance Summary</h3>
            <p>Live outstanding payables and held refundable security deposits per supplier</p>
          </div>
          <button
            type="button"
            className="secondary-button eqp-compact-btn"
            onClick={exportFinanceRentalReport}
          >
            <Download size={14} /> Export Ledger CSV
          </button>
        </div>
        <div className="eqp-supplier-balance-grid">
          {state.suppliers.map((sup) => {
            const summary = summarizeSupplierBalances(state.externalRentals, sup.id);
            if (summary.rentalCount === 0) return null;
            return (
              <div className="eqp-supplier-mini-card" key={sup.id}>
                <div className="eqp-feed-title">
                  <Building2 size={14} />
                  <strong>{sup.name}</strong>
                </div>
                <small>{summary.rentalCount} rental(s)</small>
                <div className="eqp-supplier-mini-nums">
                  <span>Expense: {formatCurrency(summary.totalExpense)}</span>
                  <span className={summary.outstandingBalance > 0 ? "eqp-text-amber" : "eqp-text-green"}>
                    Due: {formatCurrency(summary.outstandingBalance)}
                  </span>
                  {summary.heldDeposits > 0 && (
                    <span>Deposit Held: {formatCurrency(summary.heldDeposits)}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="eqp-toolbar panel">
        <div className="eqp-search-box">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search rental code, equipment, supplier, or project..."
          />
        </div>
        <div className="eqp-toolbar-controls">
          <select value={supplierFilter} onChange={(e) => setSupplierFilter(e.target.value)}>
            <option value="All">All suppliers</option>
            {state.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
            <option value="All">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="All">All payment statuses</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Partially Paid">Partially Paid</option>
            <option value="Paid">Paid</option>
          </select>
        </div>
      </div>

      <div className="panel eqp-table-panel">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Equipment & Supplier</th>
                <th>Project</th>
                <th>Duration & Pricing</th>
                <th>Rental Expense</th>
                <th>Paid / Balance</th>
                <th>Deposit (Separate)</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRentals.map((r) => (
                <tr key={r.id}>
                  <td className="eqp-code-mono">{r.code}</td>
                  <td>
                    <div className="eqp-cell-stack">
                      <strong>{r.equipmentName}</strong>
                      <small>{r.supplierName}</small>
                    </div>
                  </td>
                  <td>{r.projectName}</td>
                  <td>
                    <div className="eqp-cell-stack">
                      <span>
                        {r.receivingDate} → {r.actualReturnDate || r.expectedReturnDate}
                      </span>
                      <small>
                        {r.quantity} × {formatCurrency(r.dailyRate)} × {r.durationDays}d
                        {r.additionalCharges > 0
                          ? ` + ${formatCurrency(r.additionalCharges)} extra`
                          : ""}
                      </small>
                    </div>
                  </td>
                  <td>
                    <strong>{formatCurrency(r.totalRentalExpense)}</strong>
                  </td>
                  <td>
                    <div className="eqp-cell-stack">
                      <span className="eqp-text-green">{formatCurrency(r.amountPaid)} paid</span>
                      <small>{formatCurrency(r.remainingBalance)} balance</small>
                    </div>
                  </td>
                  <td>
                    {r.securityDeposit > 0
                      ? `${formatCurrency(r.securityDeposit)} (${r.securityDepositStatus})`
                      : "—"}
                  </td>
                  <td>
                    <span className={`eqp-status-badge ${paymentBadgeClass(r.paymentStatus)}`}>
                      {r.paymentStatus}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="primary-button eqp-compact-btn"
                      onClick={() => setDetailRentalId(r.id)}
                    >
                      {canManageFinancePayments ? (
                        <>
                          <Plus size={13} /> Payments & Deposit
                        </>
                      ) : (
                        <>
                          <Eye size={13} /> View Ledger
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {detailRentalId && (
        <RentalDetailAndPaymentsModal
          rentalId={detailRentalId}
          onClose={() => setDetailRentalId(null)}
        />
      )}
    </section>
  );
}
