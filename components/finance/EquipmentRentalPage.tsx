"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileCheck2,
  FileText,
  History,
  Landmark,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { Project } from "../../lib/types";
import { PageHeader } from "../common/PageHeader";
import { useEquipmentWorkspace } from "../../lib/context/EquipmentContext";
import { escapeCsvCell, formatCurrency, summarizeSupplierBalances } from "../../lib/equipment-logic";
import { RentalDetailAndPaymentsModal } from "../equipment/ExternalRentalsTab";
import {
  FinancePayablesAuditEntry,
  PayableCurrency,
  SupplierInvoiceRecord,
  SupplierPayableCommitment,
  SupplierPayableLedgerSummary,
  SupplierPayableTransaction,
} from "../../lib/finance-payables-types";
import { formatPayableMoney, round2 } from "../../lib/finance-payables-logic";
import { safeParseJson } from "../../lib/safe-json";

type SupplierPayableSubtab =
  | "commitments"
  | "invoices"
  | "deposits"
  | "balances"
  | "direct-rentals";

const PAYMENT_METHODS = ["Bank Transfer", "Cash", "Cheque", "Card", "Mobile Wallet"];

function paymentBadgeClass(status: "Paid" | "Unpaid" | "Partially Paid") {
  if (status === "Paid") return "is-available";
  if (status === "Partially Paid") return "is-maintenance";
  return "is-lost";
}

function reviewBadgeClass(status: string) {
  if (status === "Approved" || status === "Verified") return "is-available";
  if (status === "Rejected") return "is-lost";
  return "is-maintenance";
}

function formatDualCurrencyPair(usdAmount: number, afnAmount: number): string {
  const parts: string[] = [];
  if (Math.abs(usdAmount) > 0.005 || Math.abs(afnAmount) <= 0.005) {
    parts.push(formatPayableMoney(usdAmount, "USD"));
  }
  if (Math.abs(afnAmount) > 0.005) {
    parts.push(formatPayableMoney(afnAmount, "AFN"));
  }
  return parts.join(" · ");
}

function RecordSupplierInvoiceModal({
  commitments,
  initialCommitmentId,
  authHeaders,
  onSuccess,
  onClose,
}: {
  commitments: SupplierPayableCommitment[];
  initialCommitmentId?: string;
  authHeaders: () => Record<string, string>;
  onSuccess: (message: string) => Promise<void>;
  onClose: () => void;
}) {
  const activeCommitments = useMemo(
    () => commitments.filter((c) => c.commitmentStatus !== "Cancelled"),
    [commitments],
  );
  const [commitmentId, setCommitmentId] = useState(
    initialCommitmentId || activeCommitments[0]?.id || "",
  );
  const selected = useMemo(
    () => activeCommitments.find((c) => c.id === commitmentId) ?? null,
    [activeCommitments, commitmentId],
  );
  const defaultRemaining = selected
    ? round2(Math.max(0, selected.committedAmount - selected.invoicedAmount))
    : 0;

  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState("");
  const [amount, setAmount] = useState<number>(
    defaultRemaining > 0 ? defaultRemaining : selected?.committedAmount ?? 0,
  );
  const [additionalCharges, setAdditionalCharges] = useState<number>(0);
  const [attachmentName, setAttachmentName] = useState("");
  const [attachmentData, setAttachmentData] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleCommitmentChange = (nextId: string) => {
    setCommitmentId(nextId);
    const next = activeCommitments.find((c) => c.id === nextId);
    if (next) {
      const rem = round2(Math.max(0, next.committedAmount - next.invoicedAmount));
      setAmount(rem > 0 ? rem : next.committedAmount);
    }
  };

  const handleAttachment = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError("Attachment must be smaller than 3 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setAttachmentName(file.name);
        setAttachmentData(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!selected) {
      setError("Select an approved supplier commitment.");
      return;
    }
    if (!invoiceNumber.trim()) {
      setError("Supplier invoice number is required.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Invoice base amount must be greater than zero.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/finance/supplier-payables", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          commitmentId: selected.id,
          invoiceNumber: invoiceNumber.trim(),
          invoiceDate,
          dueDate: dueDate || undefined,
          amount: round2(amount),
          additionalCharges: round2(Math.max(0, additionalCharges || 0)),
          attachmentName: attachmentName || undefined,
          attachmentData: attachmentData || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      const json = await safeParseJson<{
        success?: boolean;
        error?: string;
        data?: SupplierInvoiceRecord;
      }>(res);
      if (!res.ok || !json?.success || !json.data) {
        setError(json?.error || "Failed to record supplier invoice.");
        setSaving(false);
        return;
      }
      await onSuccess(
        `Recorded supplier invoice #${json.data.invoiceNumber} (${json.data.invoiceCode}) for ${selected.supplierName}.`,
      );
      onClose();
    } catch {
      setError("Network error while recording supplier invoice.");
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal staff-modal eqp-modal-wide"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">FINANCE / EXTERNAL SUPPLIER PAYABLES</span>
            <h2>Record Supplier Invoice</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="dialog-form">
          {error && (
            <div className="eqp-alert-banner is-error">
              <span>{error}</span>
            </div>
          )}

          <div className="eqp-alert-banner is-info">
            <span>
              Invoices link strictly to approved project supplier commitments, enter Pending Verification, and keep refundable security deposits separate from rental expenses.
            </span>
          </div>

          {activeCommitments.length === 0 ? (
            <div className="empty-state">
              <FileCheck2 size={24} />
              <h3>No approved supplier commitments</h3>
              <p>
                Approve a production project containing external supplier equipment allocations to generate supplier payable commitments.
              </p>
            </div>
          ) : (
            <>
              <label>
                Approved Supplier Commitment *
                <select
                  value={commitmentId}
                  onChange={(e) => handleCommitmentChange(e.target.value)}
                >
                  {activeCommitments.map((c) => {
                    const uninvoiced = round2(Math.max(0, c.committedAmount - c.invoicedAmount));
                    return (
                      <option key={c.id} value={c.id}>
                        {c.commitmentCode} · {c.supplierName} — {c.equipmentName} ({c.projectId}) · Uninvoiced:{" "}
                        {formatPayableMoney(uninvoiced, c.currency)}
                      </option>
                    );
                  })}
                </select>
              </label>

              {selected && (
                <div className="eqp-detail-metrics">
                  <div>
                    <small>Project &amp; Allocation</small>
                    <strong>
                      {selected.projectId} · {selected.allocationCode}
                    </strong>
                  </div>
                  <div>
                    <small>Committed Rental</small>
                    <strong>{formatPayableMoney(selected.committedAmount, selected.currency)}</strong>
                  </div>
                  <div>
                    <small>Already Invoiced</small>
                    <strong>{formatPayableMoney(selected.invoicedAmount, selected.currency)}</strong>
                  </div>
                  <div>
                    <small>Refundable Deposit Held</small>
                    <strong>{formatPayableMoney(selected.netDepositHeld, selected.currency)}</strong>
                  </div>
                </div>
              )}

              <div className="eqp-form-grid">
                <label>
                  Supplier Invoice Number *
                  <input
                    required
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="e.g. SUP-INV-2026-091"
                  />
                </label>

                <label>
                  Invoice Date *
                  <input
                    type="date"
                    required
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                  />
                </label>

                <label>
                  Due Date
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </label>

                <label>
                  Base Rental Amount ({selected?.currency ?? "USD"}) *
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value) || 0)}
                  />
                </label>

                <label>
                  Additional Rental Charges ({selected?.currency ?? "USD"})
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={additionalCharges}
                    onChange={(e) => setAdditionalCharges(Number(e.target.value) || 0)}
                  />
                </label>

                <label>
                  Total Invoice Expense
                  <input
                    disabled
                    value={formatPayableMoney(
                      round2((amount || 0) + (additionalCharges || 0)),
                      selected?.currency ?? "USD",
                    )}
                  />
                </label>
              </div>

              <div className="eqp-form-grid">
                <div className="eqp-cell-stack">
                  <span style={{ fontSize: 12, fontWeight: 600, color: "#334155" }}>
                    Supplier Invoice Attachment (optional)
                  </span>
                  <div className="eqp-upload-row">
                    <label className="secondary-button eqp-compact-btn" style={{ cursor: "pointer" }}>
                      <Upload size={14} />
                      <span>{attachmentName ? "Replace File" : "Upload Invoice Scan"}</span>
                      <input type="file" hidden onChange={handleAttachment} />
                    </label>
                    {attachmentName && <small>{attachmentName}</small>}
                  </div>
                </div>
                <label>
                  Notes / Expense Reference
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Dispatch docket, agreed accessories, delivery terms..."
                  />
                </label>
              </div>
            </>
          )}

          <div className="dialog-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            {activeCommitments.length > 0 && (
              <button type="submit" className="primary-button" disabled={saving}>
                {saving ? "Recording..." : "Record Supplier Invoice"}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

function SupplierCommitmentDetailModal({
  commitment,
  invoices,
  transactions,
  canVerify,
  canApprove,
  canPayAndDeposit,
  authHeaders,
  onSuccess,
  onClose,
}: {
  commitment: SupplierPayableCommitment;
  invoices: SupplierInvoiceRecord[];
  transactions: SupplierPayableTransaction[];
  canVerify: boolean;
  canApprove: boolean;
  canPayAndDeposit: boolean;
  authHeaders: () => Record<string, string>;
  onSuccess: (message: string) => Promise<void>;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"overview" | "pay" | "deposit">("overview");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rejectingInvoiceId, setRejectingInvoiceId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  // Payment form state
  const approvedInvoices = useMemo(
    () =>
      invoices.filter(
        (i) => i.approvalStatus === "Approved" && i.outstandingAmount > 0.005,
      ),
    [invoices],
  );
  const [payInvoiceId, setPayInvoiceId] = useState<string>(approvedInvoices[0]?.id ?? "");
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payAmount, setPayAmount] = useState<number>(
    approvedInvoices[0]?.outstandingAmount ?? commitment.outstandingBalance,
  );
  const [payMethod, setPayMethod] = useState("Bank Transfer");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");

  // Deposit form state
  const [depositAction, setDepositAction] = useState<
    "hold_deposit" | "refund_deposit" | "apply_deposit"
  >(commitment.netDepositHeld > 0 ? "refund_deposit" : "hold_deposit");
  const [depDate, setDepDate] = useState(new Date().toISOString().slice(0, 10));
  const [depAmount, setDepAmount] = useState<number>(
    commitment.netDepositHeld > 0 ? commitment.netDepositHeld : 0,
  );
  const [depMethod, setDepMethod] = useState("Bank Transfer");
  const [depRef, setDepRef] = useState("");
  const [depNotes, setDepNotes] = useState("");

  const runPatch = async (payload: Record<string, unknown>, successMsg: string) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/finance/supplier-payables/${commitment.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const json = await safeParseJson<{ success?: boolean; error?: string }>(res);
      if (!res.ok || !json?.success) {
        setError(json?.error || "Failed to update supplier payable.");
        setBusy(false);
        return false;
      }
      await onSuccess(successMsg);
      setBusy(false);
      return true;
    } catch {
      setError("Network error while updating supplier payable.");
      setBusy(false);
      return false;
    }
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await runPatch(
      {
        action: "record_payment",
        invoiceId: payInvoiceId || undefined,
        transactionDate: payDate,
        amount: round2(payAmount),
        paymentMethod: payMethod,
        referenceNumber: payRef.trim() || undefined,
        notes: payNotes.trim() || undefined,
      },
      `Recorded ${formatPayableMoney(payAmount, commitment.currency)} payment on ${commitment.commitmentCode}.`,
    );
    if (ok) {
      setPayRef("");
      setPayNotes("");
      setActiveTab("overview");
    }
  };

  const handleDepositAction = async (e: FormEvent) => {
    e.preventDefault();
    const payload =
      depositAction === "apply_deposit"
        ? {
            action: "apply_deposit",
            transactionDate: depDate,
            amount: round2(depAmount),
            notes: depNotes.trim() || undefined,
          }
        : {
            action: depositAction,
            transactionDate: depDate,
            amount: round2(depAmount),
            paymentMethod: depMethod,
            referenceNumber: depRef.trim() || undefined,
            notes: depNotes.trim() || undefined,
          };
    const label =
      depositAction === "hold_deposit"
        ? "Held refundable security deposit"
        : depositAction === "refund_deposit"
          ? "Refunded security deposit"
          : "Applied deposit toward rental payable";
    const ok = await runPatch(
      payload,
      `${label} (${formatPayableMoney(depAmount, commitment.currency)}) on ${commitment.commitmentCode}.`,
    );
    if (ok) {
      setDepRef("");
      setDepNotes("");
      setActiveTab("overview");
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal staff-modal eqp-modal-wide"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">
              {commitment.commitmentCode} · {commitment.projectId} · {commitment.allocationCode}
            </span>
            <h2>
              {commitment.supplierName} — {commitment.equipmentName}
            </h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="eqp-detail-body">
          {error && (
            <div className="eqp-alert-banner is-error">
              <span>{error}</span>
            </div>
          )}

          <div className="eqp-detail-metrics">
            <div>
              <small>Committed Rental</small>
              <strong>{formatPayableMoney(commitment.committedAmount, commitment.currency)}</strong>
            </div>
            <div>
              <small>Total Rental Expense</small>
              <strong>
                {formatPayableMoney(commitment.totalRentalExpense, commitment.currency)}
              </strong>
            </div>
            <div>
              <small>Invoiced</small>
              <strong>{formatPayableMoney(commitment.invoicedAmount, commitment.currency)}</strong>
            </div>
            <div>
              <small>Rental Paid</small>
              <strong className="eqp-text-green">
                {formatPayableMoney(commitment.paidAmount, commitment.currency)}
              </strong>
            </div>
            <div>
              <small>Outstanding Payable</small>
              <strong className={commitment.outstandingBalance > 0 ? "eqp-text-amber" : ""}>
                {formatPayableMoney(commitment.outstandingBalance, commitment.currency)}
              </strong>
            </div>
            <div>
              <small>Net Deposit Held (Separate)</small>
              <strong>{formatPayableMoney(commitment.netDepositHeld, commitment.currency)}</strong>
            </div>
          </div>

          <div className="eqp-subview-pills">
            <button
              type="button"
              className={activeTab === "overview" ? "selected" : ""}
              onClick={() => setActiveTab("overview")}
            >
              Invoices &amp; Ledger ({invoices.length + transactions.length})
            </button>
            {canPayAndDeposit && commitment.outstandingBalance > 0.005 && (
              <button
                type="button"
                className={activeTab === "pay" ? "selected" : ""}
                onClick={() => setActiveTab("pay")}
              >
                Record Rental Payment
              </button>
            )}
            {canPayAndDeposit && (
              <button
                type="button"
                className={activeTab === "deposit" ? "selected" : ""}
                onClick={() => setActiveTab("deposit")}
              >
                Security Deposit ({formatPayableMoney(commitment.netDepositHeld, commitment.currency)})
              </button>
            )}
          </div>

          {activeTab === "overview" && (
            <>
              <div className="eqp-subpanel">
                <div className="eqp-subpanel-head">
                  <FileText size={15} />
                  <strong>Linked Supplier Invoices ({invoices.length})</strong>
                </div>
                {invoices.length === 0 ? (
                  <small style={{ color: "#64748b" }}>
                    No supplier invoices recorded against {commitment.commitmentCode} yet.
                  </small>
                ) : (
                  invoices.map((inv) => (
                    <div key={inv.id} className="eqp-mini-row" style={{ flexWrap: "wrap", gap: 10 }}>
                      <div className="eqp-cell-stack">
                        <strong>
                          {inv.invoiceCode} · #{inv.invoiceNumber}
                        </strong>
                        <small>
                          Date: {inv.invoiceDate}
                          {inv.dueDate ? ` · Due: ${inv.dueDate}` : ""} · Total:{" "}
                          {formatPayableMoney(inv.totalAmount, inv.currency)} · Paid:{" "}
                          {formatPayableMoney(inv.paidAmount, inv.currency)} · Due:{" "}
                          {formatPayableMoney(inv.outstandingAmount, inv.currency)}
                        </small>
                        {inv.rejectionReason && (
                          <small style={{ color: "#b91c1c" }}>Rejected: {inv.rejectionReason}</small>
                        )}
                      </div>
                      <div className="eqp-actions" style={{ flexWrap: "wrap" }}>
                        <span className={`eqp-status-badge ${reviewBadgeClass(inv.verificationStatus)}`}>
                          {inv.verificationStatus}
                        </span>
                        <span className={`eqp-status-badge ${reviewBadgeClass(inv.approvalStatus)}`}>
                          {inv.approvalStatus}
                        </span>
                        {inv.verificationStatus === "Pending Verification" && canVerify && (
                          <>
                            <button
                              type="button"
                              className="primary-button eqp-compact-btn"
                              disabled={busy}
                              onClick={() =>
                                runPatch(
                                  { action: "verify_invoice", invoiceId: inv.id },
                                  `Verified supplier invoice ${inv.invoiceCode}.`,
                                )
                              }
                            >
                              <CheckCircle2 size={13} /> Verify
                            </button>
                            <button
                              type="button"
                              className="secondary-button eqp-compact-btn"
                              disabled={busy}
                              onClick={() => {
                                setRejectingInvoiceId(inv.id);
                                setRejectReason("");
                              }}
                            >
                              <XCircle size={13} /> Reject
                            </button>
                          </>
                        )}
                        {inv.verificationStatus === "Verified" &&
                          inv.approvalStatus === "Pending Approval" &&
                          canApprove && (
                            <>
                              <button
                                type="button"
                                className="primary-button eqp-compact-btn"
                                disabled={busy}
                                onClick={() =>
                                  runPatch(
                                    { action: "approve_invoice", invoiceId: inv.id },
                                    `Approved supplier invoice ${inv.invoiceCode}.`,
                                  )
                                }
                              >
                                <ShieldCheck size={13} /> Approve
                              </button>
                              <button
                                type="button"
                                className="secondary-button eqp-compact-btn"
                                disabled={busy}
                                onClick={() => {
                                  setRejectingInvoiceId(inv.id);
                                  setRejectReason("");
                                }}
                              >
                                <XCircle size={13} /> Reject
                              </button>
                            </>
                          )}
                      </div>
                    </div>
                  ))
                )}

                {rejectingInvoiceId && (
                  <div className="eqp-subpanel" style={{ background: "#ffffff" }}>
                    <label>
                      Invoice Rejection Reason *
                      <textarea
                        rows={2}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Reason for rejecting supplier invoice..."
                      />
                    </label>
                    <div className="eqp-actions" style={{ justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        className="secondary-button eqp-compact-btn"
                        onClick={() => setRejectingInvoiceId(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="primary-button eqp-compact-btn"
                        disabled={busy || rejectReason.trim().length < 3}
                        onClick={async () => {
                          const ok = await runPatch(
                            {
                              action: "reject_invoice",
                              invoiceId: rejectingInvoiceId,
                              reason: rejectReason.trim(),
                            },
                            "Rejected supplier invoice.",
                          );
                          if (ok) setRejectingInvoiceId(null);
                        }}
                      >
                        Confirm Reject
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="eqp-subpanel">
                <div className="eqp-subpanel-head">
                  <History size={15} />
                  <strong>Payment &amp; Security Deposit Transactions ({transactions.length})</strong>
                </div>
                {transactions.length === 0 ? (
                  <small style={{ color: "#64748b" }}>
                    No payments or security deposits recorded yet. Approved commitments start with zero actual payments until Finance records a settlement.
                  </small>
                ) : (
                  transactions.map((tx) => (
                    <div key={tx.id} className="eqp-mini-row">
                      <div className="eqp-cell-stack">
                        <strong>
                          {tx.transactionCode} · {tx.transactionType}
                          {tx.invoiceNumber ? ` (#${tx.invoiceNumber})` : ""}
                        </strong>
                        <small>
                          {tx.transactionDate} · {tx.paymentMethod}
                          {tx.referenceNumber ? ` · Ref: ${tx.referenceNumber}` : ""} · By{" "}
                          {tx.recordedBy}
                        </small>
                        {tx.notes && <small>{tx.notes}</small>}
                      </div>
                      <strong>{formatPayableMoney(tx.amount, tx.currency)}</strong>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {activeTab === "pay" && (
            <form onSubmit={handleRecordPayment} className="eqp-subpanel">
              <div className="eqp-subpanel-head">
                <CreditCard size={15} />
                <strong>Record Partial or Full Rental Payment</strong>
              </div>
              <div className="eqp-form-grid">
                <label>
                  Link to Approved Invoice (optional)
                  <select
                    value={payInvoiceId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setPayInvoiceId(nextId);
                      const inv = approvedInvoices.find((i) => i.id === nextId);
                      if (inv) setPayAmount(inv.outstandingAmount);
                      else setPayAmount(commitment.outstandingBalance);
                    }}
                  >
                    <option value="">Direct Commitment Rental Payment (No specific invoice)</option>
                    {approvedInvoices.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoiceCode} · #{inv.invoiceNumber} — Due{" "}
                        {formatPayableMoney(inv.outstandingAmount, inv.currency)}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Payment Date *
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                  />
                </label>

                <label>
                  Amount ({commitment.currency}) *
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="any"
                    max={
                      payInvoiceId
                        ? approvedInvoices.find((i) => i.id === payInvoiceId)?.outstandingAmount ??
                          commitment.outstandingBalance
                        : commitment.outstandingBalance
                    }
                    value={payAmount}
                    onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
                  />
                </label>

                <label>
                  Payment Method *
                  <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Bank / Voucher Reference
                  <input
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="e.g. AIB-SUP-9901"
                  />
                </label>

                <label>
                  Payment Notes
                  <input
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder="Installment or settlement memo..."
                  />
                </label>
              </div>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setActiveTab("overview")}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-button" disabled={busy}>
                  {busy ? "Recording..." : "Record Supplier Payment"}
                </button>
              </div>
            </form>
          )}

          {activeTab === "deposit" && (
            <form onSubmit={handleDepositAction} className="eqp-subpanel">
              <div className="eqp-subpanel-head">
                <ShieldCheck size={15} />
                <strong>Refundable Security Deposit Ledger (Separate from Rental Expense)</strong>
              </div>
              <small style={{ color: "#475569" }}>
                Held: {formatPayableMoney(commitment.depositHeld, commitment.currency)} · Refunded:{" "}
                {formatPayableMoney(commitment.depositRefunded, commitment.currency)} · Applied:{" "}
                {formatPayableMoney(commitment.depositApplied, commitment.currency)} · Net Held:{" "}
                <strong>{formatPayableMoney(commitment.netDepositHeld, commitment.currency)}</strong>
              </small>
              <div className="eqp-form-grid">
                <label>
                  Deposit Action *
                  <select
                    value={depositAction}
                    onChange={(e) => {
                      const next = e.target.value as typeof depositAction;
                      setDepositAction(next);
                      if (next === "refund_deposit") setDepAmount(commitment.netDepositHeld);
                      else if (next === "apply_deposit") {
                        setDepAmount(
                          Math.min(commitment.netDepositHeld, commitment.outstandingBalance),
                        );
                      }
                    }}
                  >
                    <option value="hold_deposit">Hold Refundable Security Deposit</option>
                    <option value="refund_deposit" disabled={commitment.netDepositHeld <= 0.005}>
                      Refund Security Deposit Back to CMCS
                    </option>
                    <option
                      value="apply_deposit"
                      disabled={
                        commitment.netDepositHeld <= 0.005 || commitment.outstandingBalance <= 0.005
                      }
                    >
                      Apply Held Deposit to Rental Payable
                    </option>
                  </select>
                </label>

                <label>
                  Transaction Date *
                  <input
                    type="date"
                    required
                    value={depDate}
                    onChange={(e) => setDepDate(e.target.value)}
                  />
                </label>

                <label>
                  Amount ({commitment.currency}) *
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="any"
                    max={
                      depositAction === "refund_deposit"
                        ? commitment.netDepositHeld
                        : depositAction === "apply_deposit"
                          ? Math.min(commitment.netDepositHeld, commitment.outstandingBalance)
                          : undefined
                    }
                    value={depAmount}
                    onChange={(e) => setDepAmount(Number(e.target.value) || 0)}
                  />
                </label>

                {depositAction !== "apply_deposit" && (
                  <label>
                    Payment Method
                    <select value={depMethod} onChange={(e) => setDepMethod(e.target.value)}>
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label>
                  Reference Number
                  <input
                    value={depRef}
                    onChange={(e) => setDepRef(e.target.value)}
                    placeholder="e.g. DEP-REF-104"
                  />
                </label>

                <label>
                  Notes
                  <input
                    value={depNotes}
                    onChange={(e) => setDepNotes(e.target.value)}
                    placeholder="Deposit slip / return condition notes..."
                  />
                </label>
              </div>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setActiveTab("overview")}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-button" disabled={busy}>
                  {busy ? "Processing..." : "Record Deposit Entry"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export function EquipmentRentalPage({
  projects,
  onNotify,
}: {
  projects: Project[];
  onNotify: (message: string) => void;
}) {
  const { state, role, actorName, canManageFinancePayments } = useEquipmentWorkspace();
  const [subtab, setSubtab] = useState<SupplierPayableSubtab>("commitments");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [supplierFilter, setSupplierFilter] = useState("All");
  const [projectFilter, setProjectFilter] = useState("All");
  const [currencyFilter, setCurrencyFilter] = useState<"All" | PayableCurrency>("All");

  // Server-backed External Supplier Payables sub-ledger state
  const [commitments, setCommitments] = useState<SupplierPayableCommitment[]>([]);
  const [invoices, setInvoices] = useState<SupplierInvoiceRecord[]>([]);
  const [transactions, setTransactions] = useState<SupplierPayableTransaction[]>([]);
  const [supplierSummaries, setSupplierSummaries] = useState<SupplierPayableLedgerSummary[]>([]);
  const [auditLogs, setAuditLogs] = useState<FinancePayablesAuditEntry[]>([]);
  const [loadingPayables, setLoadingPayables] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Modals
  const [detailRentalId, setDetailRentalId] = useState<string | null>(null);
  const [detailCommitmentId, setDetailCommitmentId] = useState<string | null>(null);
  const [invoiceModalCommitmentId, setInvoiceModalCommitmentId] = useState<string | null>(null);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);

  const canRecordOrVerifyInvoice =
    role === "finance" || role === "ceo" || role === "hoo" || role === "admin";
  const canApproveInvoice = role === "ceo" || role === "hoo" || role === "admin";

  const authHeaders = useCallback(() => {
    let token = "";
    try {
      token = window.localStorage.getItem("accessToken") || "";
    } catch {
      token = "";
    }
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "x-cmcs-role": role,
      "x-cmcs-actor": actorName,
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  }, [actorName, role]);

  const loadSupplierPayables = useCallback(async () => {
    setLoadError("");
    try {
      const res = await fetch("/api/finance/supplier-payables", {
        headers: authHeaders(),
        cache: "no-store",
      });
      if (!res.ok) {
        setLoadError("Unable to load External Supplier Payables sub-ledger.");
        return;
      }
      const json = await safeParseJson<{
        success?: boolean;
        data?: {
          commitments?: SupplierPayableCommitment[];
          invoices?: SupplierInvoiceRecord[];
          transactions?: SupplierPayableTransaction[];
          auditLogs?: FinancePayablesAuditEntry[];
        };
        supplierSummaries?: SupplierPayableLedgerSummary[];
      }>(res);
      if (json?.success && json.data) {
        setCommitments(json.data.commitments ?? []);
        setInvoices(json.data.invoices ?? []);
        setTransactions(json.data.transactions ?? []);
        setAuditLogs(json.data.auditLogs ?? []);
        setSupplierSummaries(json.supplierSummaries ?? []);
      }
    } catch {
      setLoadError("Network error while loading External Supplier Payables.");
    } finally {
      setLoadingPayables(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    loadSupplierPayables();
  }, [loadSupplierPayables, projects]);

  const activeCommitments = useMemo(
    () => commitments.filter((c) => c.commitmentStatus !== "Cancelled"),
    [commitments],
  );

  const kpiStats = useMemo(() => {
    const sumCur = (currency: PayableCurrency) => {
      const rows = activeCommitments.filter((c) => c.currency === currency);
      return {
        expense: round2(rows.reduce((s, r) => s + r.totalRentalExpense, 0)),
        paid: round2(rows.reduce((s, r) => s + r.paidAmount, 0)),
        outstanding: round2(rows.reduce((s, r) => s + r.outstandingBalance, 0)),
        depositHeld: round2(rows.reduce((s, r) => s + r.netDepositHeld, 0)),
      };
    };
    const usd = sumCur("USD");
    const afn = sumCur("AFN");
    const unpaidCount = activeCommitments.filter((c) => c.paymentStatus !== "Paid").length;
    const pendingInvoices = invoices.filter(
      (i) =>
        i.verificationStatus === "Pending Verification" ||
        (i.verificationStatus === "Verified" && i.approvalStatus === "Pending Approval"),
    ).length;

    return { usd, afn, unpaidCount, pendingInvoices };
  }, [activeCommitments, invoices]);

  const supplierOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of state.suppliers) map.set(s.id, s.name);
    for (const c of commitments) {
      if (!map.has(c.supplierId)) map.set(c.supplierId, c.supplierName);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [commitments, state.suppliers]);

  const filteredCommitments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeCommitments.filter((c) => {
      if (supplierFilter !== "All" && c.supplierId !== supplierFilter) return false;
      if (projectFilter !== "All" && c.projectId !== projectFilter) return false;
      if (currencyFilter !== "All" && c.currency !== currencyFilter) return false;
      if (statusFilter !== "All" && c.paymentStatus !== statusFilter) return false;
      if (
        q &&
        !`${c.commitmentCode} ${c.allocationCode} ${c.supplierName} ${c.equipmentName} ${c.projectId} ${c.projectName}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeCommitments, currencyFilter, projectFilter, search, statusFilter, supplierFilter]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (supplierFilter !== "All" && inv.supplierId !== supplierFilter) return false;
      if (projectFilter !== "All" && inv.projectId !== projectFilter) return false;
      if (currencyFilter !== "All" && inv.currency !== currencyFilter) return false;
      if (statusFilter !== "All" && inv.paymentStatus !== statusFilter) return false;
      if (
        q &&
        !`${inv.invoiceCode} ${inv.invoiceNumber} ${inv.commitmentCode} ${inv.supplierName} ${inv.projectId} ${inv.projectName}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [currencyFilter, invoices, projectFilter, search, statusFilter, supplierFilter]);

  const depositTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (
        tx.transactionType !== "Security Deposit Held" &&
        tx.transactionType !== "Security Deposit Refunded" &&
        tx.transactionType !== "Deposit Applied"
      ) {
        return false;
      }
      if (supplierFilter !== "All" && tx.supplierId !== supplierFilter) return false;
      if (projectFilter !== "All" && tx.projectId !== projectFilter) return false;
      if (currencyFilter !== "All" && tx.currency !== currencyFilter) return false;
      if (
        q &&
        !`${tx.transactionCode} ${tx.commitmentCode} ${tx.supplierName} ${tx.projectName} ${tx.referenceNumber}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [currencyFilter, projectFilter, search, supplierFilter, transactions]);

  const filteredDirectRentals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.externalRentals.filter((r) => {
      const matchSearch =
        !q ||
        r.code.toLowerCase().includes(q) ||
        r.equipmentName.toLowerCase().includes(q) ||
        r.supplierName.toLowerCase().includes(q) ||
        r.projectName.toLowerCase().includes(q);
      const matchStatus = statusFilter === "All" || r.paymentStatus === statusFilter;
      const matchSupplier = supplierFilter === "All" || r.supplierId === supplierFilter;
      const matchProject = projectFilter === "All" || r.projectId === projectFilter;
      return matchSearch && matchStatus && matchSupplier && matchProject;
    });
  }, [projectFilter, search, state.externalRentals, statusFilter, supplierFilter]);

  const detailCommitment = useMemo(
    () => commitments.find((c) => c.id === detailCommitmentId) ?? null,
    [commitments, detailCommitmentId],
  );

  function exportSupplierPayablesCsv() {
    if (subtab === "direct-rentals") {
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
      const rows = filteredDirectRentals.map((r) => [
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
      return;
    }

    const headers = [
      "Commitment Code",
      "Project ID",
      "Project Name",
      "Allocation Code",
      "Supplier",
      "Equipment",
      "Currency",
      "Committed Amount",
      "Additional Charges",
      "Total Rental Expense",
      "Invoiced Amount",
      "Paid Amount",
      "Outstanding Balance",
      "Net Refundable Deposit Held",
      "Commitment Status",
      "Payment Status",
    ];
    const rows = filteredCommitments.map((c) => [
      c.commitmentCode,
      c.projectId,
      c.projectName,
      c.allocationCode,
      c.supplierName,
      c.equipmentName,
      c.currency,
      c.committedAmount,
      c.additionalCharges,
      c.totalRentalExpense,
      c.invoicedAmount,
      c.paidAmount,
      c.outstandingBalance,
      c.netDepositHeld,
      c.commitmentStatus,
      c.paymentStatus,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cmcs-external-supplier-payables-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("Exported External Supplier Payables sub-ledger.");
  }

  return (
    <section className="page-section eqp-workspace">
      <PageHeader
        eyebrow="FINANCE / EXTERNAL SUPPLIER PAYABLES"
        title="External Supplier Payables & Equipment Rentals"
        copy="Project-linked supplier payable commitments created on project approval, supplier invoice verification, partial/full settlements, and separately tracked refundable security deposits."
        action={canRecordOrVerifyInvoice && activeCommitments.length > 0 ? "Record Supplier Invoice" : undefined}
        onAction={() => {
          setInvoiceModalCommitmentId(null);
          setShowInvoiceModal(true);
        }}
      />

      {loadError && (
        <div className="eqp-alert-banner is-error">
          <span>{loadError}</span>
          <button
            type="button"
            className="secondary-button eqp-compact-btn"
            onClick={loadSupplierPayables}
          >
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      <div className="eqp-kpi-grid">
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-icon eqp-icon-blue">
              <Package size={17} />
            </span>
            <span className="eqp-kpi-label">Approved Rental Payables</span>
          </div>
          <div className="eqp-kpi-value">
            {formatDualCurrencyPair(kpiStats.usd.expense, kpiStats.afn.expense)}
          </div>
          <div className="eqp-kpi-sub">
            {activeCommitments.length} approved commitment(s) · Excludes refundable deposits
          </div>
        </div>

        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-icon eqp-icon-green">
              <CreditCard size={17} />
            </span>
            <span className="eqp-kpi-label">Rental Payments Settled</span>
          </div>
          <div className="eqp-kpi-value">
            {formatDualCurrencyPair(kpiStats.usd.paid, kpiStats.afn.paid)}
          </div>
          <div className="eqp-kpi-sub">
            Recorded via invoice &amp; rental payment workflows only
          </div>
        </div>

        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-icon eqp-icon-amber">
              <TrendingUp size={17} />
            </span>
            <span className="eqp-kpi-label">Outstanding Supplier Balance</span>
          </div>
          <div className="eqp-kpi-value">
            {formatDualCurrencyPair(kpiStats.usd.outstanding, kpiStats.afn.outstanding)}
          </div>
          <div className="eqp-kpi-sub">
            {kpiStats.unpaidCount} commitment(s) unpaid · {kpiStats.pendingInvoices} invoice(s) in review
          </div>
        </div>

        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-icon eqp-icon-slate">
              <ShieldCheck size={17} />
            </span>
            <span className="eqp-kpi-label">Refundable Deposits Held</span>
          </div>
          <div className="eqp-kpi-value">
            {formatDualCurrencyPair(kpiStats.usd.depositHeld, kpiStats.afn.depositHeld)}
          </div>
          <div className="eqp-kpi-sub">
            Kept strictly separate from supplier rental expenses
          </div>
        </div>
      </div>

      <div className="eqp-subnav" role="tablist" aria-label="External supplier payable views">
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "commitments"}
          className={`eqp-subnav-tab ${subtab === "commitments" ? "selected" : ""}`}
          onClick={() => setSubtab("commitments")}
        >
          <Landmark size={14} />
          <span>Approved Project Commitments</span>
          <span className="eqp-tab-count">{activeCommitments.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "invoices"}
          className={`eqp-subnav-tab ${subtab === "invoices" ? "selected" : ""}`}
          onClick={() => setSubtab("invoices")}
        >
          <FileText size={14} />
          <span>Supplier Invoices</span>
          <span className="eqp-tab-count">{invoices.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "deposits"}
          className={`eqp-subnav-tab ${subtab === "deposits" ? "selected" : ""}`}
          onClick={() => setSubtab("deposits")}
        >
          <ShieldCheck size={14} />
          <span>Refundable Deposits</span>
          <span className="eqp-tab-count">{depositTransactions.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "balances"}
          className={`eqp-subnav-tab ${subtab === "balances" ? "selected" : ""}`}
          onClick={() => setSubtab("balances")}
        >
          <Building2 size={14} />
          <span>Supplier Balances</span>
          <span className="eqp-tab-count">{supplierSummaries.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "direct-rentals"}
          className={`eqp-subnav-tab ${subtab === "direct-rentals" ? "selected" : ""}`}
          onClick={() => setSubtab("direct-rentals")}
        >
          <Receipt size={14} />
          <span>Direct Rental Ledger</span>
          <span className="eqp-tab-count">{state.externalRentals.length}</span>
        </button>
      </div>

      <div className="eqp-toolbar panel">
        <div className="eqp-search-box">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search commitment code, invoice #, supplier, equipment, or project..."
          />
        </div>
        <div className="eqp-toolbar-controls">
          <select value={supplierFilter} onChange={(e) => setSupplierFilter(e.target.value)}>
            <option value="All">All suppliers</option>
            {supplierOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
            <option value="All">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id} · {p.name}
              </option>
            ))}
          </select>
          {subtab !== "direct-rentals" && (
            <select
              value={currencyFilter}
              onChange={(e) => setCurrencyFilter(e.target.value as "All" | PayableCurrency)}
            >
              <option value="All">All currencies</option>
              <option value="USD">USD</option>
              <option value="AFN">AFN</option>
            </select>
          )}
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="All">All payment statuses</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Partially Paid">Partially Paid</option>
            <option value="Paid">Paid</option>
          </select>
          <button
            type="button"
            className="secondary-button eqp-compact-btn"
            onClick={exportSupplierPayablesCsv}
          >
            <Download size={14} /> Export CSV
          </button>
        </div>
      </div>

      {subtab === "commitments" && (
        <div className="panel eqp-table-panel">
          {loadingPayables ? (
            <div className="empty-state">
              <RefreshCw size={22} />
              <p>Loading approved project supplier commitments...</p>
            </div>
          ) : filteredCommitments.length === 0 ? (
            <div className="empty-state">
              <Landmark size={26} />
              <h3>No approved supplier commitments match filters</h3>
              <p>
                Draft and unapproved projects never create commitments. When a project with external supplier equipment allocations is Approved, linked payable commitments appear here with $0 paid until invoiced or settled.
              </p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table eqp-data-table">
                <thead>
                  <tr>
                    <th>Commitment</th>
                    <th>Supplier &amp; Equipment</th>
                    <th>Source Project</th>
                    <th>Rental Expense</th>
                    <th>Invoiced / Paid / Due</th>
                    <th>Deposit (Separate)</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCommitments.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <div className="eqp-cell-stack">
                          <span className="eqp-code-mono">{c.commitmentCode}</span>
                          <small>
                            {c.allocationCode} · {c.currency}
                          </small>
                        </div>
                      </td>
                      <td>
                        <div className="eqp-cell-stack">
                          <strong>{c.supplierName}</strong>
                          <small>
                            {c.equipmentName} · {c.quantity} × {formatPayableMoney(c.unitRate, c.currency)} ×{" "}
                            {c.durationUnits} ({c.unitType})
                          </small>
                          <small>
                            {c.startDate} → {c.endDate}
                          </small>
                        </div>
                      </td>
                      <td>
                        <div className="eqp-cell-stack">
                          <strong>{c.projectName}</strong>
                          <small className="eqp-code-mono">{c.projectId}</small>
                        </div>
                      </td>
                      <td>
                        <div className="eqp-cell-stack">
                          <strong>{formatPayableMoney(c.totalRentalExpense, c.currency)}</strong>
                          {c.additionalCharges > 0 && (
                            <small>
                              Includes {formatPayableMoney(c.additionalCharges, c.currency)} extras
                            </small>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="eqp-cell-stack">
                          <small>Invoiced: {formatPayableMoney(c.invoicedAmount, c.currency)}</small>
                          <span className="eqp-text-green">
                            Paid: {formatPayableMoney(c.paidAmount, c.currency)}
                          </span>
                          <small className={c.outstandingBalance > 0 ? "eqp-text-amber" : ""}>
                            Due: {formatPayableMoney(c.outstandingBalance, c.currency)}
                          </small>
                        </div>
                      </td>
                      <td>
                        {c.depositHeld > 0 || c.netDepositHeld > 0 ? (
                          <div className="eqp-cell-stack">
                            <strong>{formatPayableMoney(c.netDepositHeld, c.currency)} held</strong>
                            <small>
                              Total: {formatPayableMoney(c.depositHeld, c.currency)} · Refunded:{" "}
                              {formatPayableMoney(c.depositRefunded, c.currency)}
                            </small>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <div className="eqp-cell-stack">
                          <span className={`eqp-status-badge ${paymentBadgeClass(c.paymentStatus)}`}>
                            {c.paymentStatus}
                          </span>
                          <small>{c.commitmentStatus}</small>
                        </div>
                      </td>
                      <td>
                        <div className="eqp-actions">
                          <button
                            type="button"
                            className="primary-button eqp-compact-btn"
                            onClick={() => setDetailCommitmentId(c.id)}
                          >
                            <Eye size={13} /> Ledger &amp; Pay
                          </button>
                          {canRecordOrVerifyInvoice && c.invoicedAmount < c.committedAmount - 0.005 && (
                            <button
                              type="button"
                              className="secondary-button eqp-compact-btn"
                              onClick={() => {
                                setInvoiceModalCommitmentId(c.id);
                                setShowInvoiceModal(true);
                              }}
                            >
                              <Plus size={13} /> Invoice
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subtab === "invoices" && (
        <div className="panel eqp-table-panel">
          {filteredInvoices.length === 0 ? (
            <div className="empty-state">
              <FileText size={26} />
              <h3>No supplier invoices match filters</h3>
              <p>
                Record a supplier invoice against an approved project commitment to verify, approve, and settle supplier expenses.
              </p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table eqp-data-table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Supplier &amp; Commitment</th>
                    <th>Project</th>
                    <th>Amount Breakdown</th>
                    <th>Review Status</th>
                    <th>Settlement</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id}>
                      <td>
                        <div className="eqp-cell-stack">
                          <span className="eqp-code-mono">{inv.invoiceCode}</span>
                          <strong>#{inv.invoiceNumber}</strong>
                          <small>{inv.invoiceDate}</small>
                        </div>
                      </td>
                      <td>
                        <div className="eqp-cell-stack">
                          <strong>{inv.supplierName}</strong>
                          <small className="eqp-code-mono">{inv.commitmentCode}</small>
                        </div>
                      </td>
                      <td>
                        <div className="eqp-cell-stack">
                          <strong>{inv.projectName}</strong>
                          <small className="eqp-code-mono">{inv.projectId}</small>
                        </div>
                      </td>
                      <td>
                        <div className="eqp-cell-stack">
                          <strong>{formatPayableMoney(inv.totalAmount, inv.currency)}</strong>
                          <small>
                            Base: {formatPayableMoney(inv.amount, inv.currency)}
                            {inv.additionalCharges > 0
                              ? ` + ${formatPayableMoney(inv.additionalCharges, inv.currency)} extras`
                              : ""}
                          </small>
                        </div>
                      </td>
                      <td>
                        <div className="eqp-cell-stack" style={{ gap: 4 }}>
                          <span className={`eqp-status-badge ${reviewBadgeClass(inv.verificationStatus)}`}>
                            {inv.verificationStatus}
                          </span>
                          <span className={`eqp-status-badge ${reviewBadgeClass(inv.approvalStatus)}`}>
                            {inv.approvalStatus}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="eqp-cell-stack">
                          <span className={`eqp-status-badge ${paymentBadgeClass(inv.paymentStatus)}`}>
                            {inv.paymentStatus}
                          </span>
                          <small>
                            Paid: {formatPayableMoney(inv.paidAmount, inv.currency)} · Due:{" "}
                            {formatPayableMoney(inv.outstandingAmount, inv.currency)}
                          </small>
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="secondary-button eqp-compact-btn"
                          onClick={() => setDetailCommitmentId(inv.commitmentId)}
                        >
                          <Eye size={13} /> Review / Settle
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subtab === "deposits" && (
        <div className="panel eqp-table-panel">
          {depositTransactions.length === 0 ? (
            <div className="empty-state">
              <ShieldCheck size={26} />
              <h3>No security deposit entries</h3>
              <p>
                Refundable security deposits held with or refunded by suppliers are tracked separately from rental expenses. Open any commitment to hold, refund, or apply a deposit.
              </p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table eqp-data-table">
                <thead>
                  <tr>
                    <th>Transaction</th>
                    <th>Type (Non-Expense)</th>
                    <th>Supplier &amp; Project</th>
                    <th>Commitment</th>
                    <th>Amount</th>
                    <th>Method &amp; Reference</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {depositTransactions.map((tx) => (
                    <tr key={tx.id}>
                      <td>
                        <div className="eqp-cell-stack">
                          <span className="eqp-code-mono">{tx.transactionCode}</span>
                          <small>{tx.transactionDate}</small>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`eqp-status-badge ${
                            tx.transactionType === "Security Deposit Refunded"
                              ? "is-available"
                              : tx.transactionType === "Security Deposit Held"
                                ? "is-booked"
                                : "is-maintenance"
                          }`}
                        >
                          {tx.transactionType}
                        </span>
                      </td>
                      <td>
                        <div className="eqp-cell-stack">
                          <strong>{tx.supplierName}</strong>
                          <small>
                            {tx.projectId} · {tx.projectName}
                          </small>
                        </div>
                      </td>
                      <td className="eqp-code-mono">{tx.commitmentCode}</td>
                      <td>
                        <strong>{formatPayableMoney(tx.amount, tx.currency)}</strong>
                      </td>
                      <td>
                        <div className="eqp-cell-stack">
                          <span>{tx.paymentMethod}</span>
                          <small>
                            {tx.referenceNumber || "—"} · By {tx.recordedBy}
                          </small>
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="secondary-button eqp-compact-btn"
                          onClick={() => setDetailCommitmentId(tx.commitmentId)}
                        >
                          <Eye size={13} /> Open Commitment
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subtab === "balances" && (
        <div className="panel eqp-panel-card">
          <div className="eqp-panel-header">
            <div>
              <h3>Supplier-Wise Balance Summary (USD &amp; AFN Separated)</h3>
              <p>
                Approved project payable commitments, rental expenses, settled payments, and separate refundable security deposits per supplier.
              </p>
            </div>
          </div>
          {supplierSummaries.length === 0 ? (
            <div className="empty-state">
              <Building2 size={24} />
              <p>No active supplier balances recorded yet.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table eqp-data-table">
                <thead>
                  <tr>
                    <th>Supplier</th>
                    <th>Currency</th>
                    <th>Commitments</th>
                    <th>Rental Expense Total</th>
                    <th>Invoiced</th>
                    <th>Paid</th>
                    <th>Outstanding Due</th>
                    <th>Net Deposit Held (Separate)</th>
                  </tr>
                </thead>
                <tbody>
                  {supplierSummaries
                    .filter((s) => supplierFilter === "All" || s.supplierId === supplierFilter)
                    .flatMap((sup) =>
                      sup.byCurrency
                        .filter((cur) => currencyFilter === "All" || cur.currency === currencyFilter)
                        .map((cur) => (
                          <tr key={`${sup.supplierId}-${cur.currency}`}>
                            <td>
                              <strong>{sup.supplierName}</strong>
                            </td>
                            <td className="eqp-code-mono">{cur.currency}</td>
                            <td>{cur.commitmentCount}</td>
                            <td>{formatPayableMoney(cur.totalRentalExpense, cur.currency)}</td>
                            <td>{formatPayableMoney(cur.totalInvoiced, cur.currency)}</td>
                            <td className="eqp-text-green">
                              {formatPayableMoney(cur.totalPaid, cur.currency)}
                            </td>
                            <td className={cur.outstandingBalance > 0 ? "eqp-text-amber" : ""}>
                              <strong>{formatPayableMoney(cur.outstandingBalance, cur.currency)}</strong>
                            </td>
                            <td>{formatPayableMoney(cur.netDepositHeld, cur.currency)}</td>
                          </tr>
                        )),
                    )}
                </tbody>
              </table>
            </div>
          )}

          {auditLogs.length > 0 && (
            <div className="eqp-subpanel">
              <div className="eqp-subpanel-head">
                <History size={15} />
                <strong>Recent Supplier Payables Audit Events ({auditLogs.slice(0, 6).length})</strong>
              </div>
              {auditLogs.slice(0, 6).map((a) => (
                <div key={a.id} className="eqp-mini-row">
                  <div className="eqp-cell-stack">
                    <strong>
                      {a.action} · {a.entityLabel}
                    </strong>
                    <small>{a.summary}</small>
                  </div>
                  <small>
                    {a.createdAt} · {a.actorName}
                  </small>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subtab === "direct-rentals" && (
        <>
          <div className="panel eqp-panel-card">
            <div className="eqp-panel-header">
              <div>
                <h3>Direct External Rental Balances</h3>
                <p>Existing manual equipment rental transactions and refundable deposits</p>
              </div>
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

          <div className="panel eqp-table-panel">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Equipment &amp; Supplier</th>
                    <th>Project</th>
                    <th>Duration &amp; Pricing</th>
                    <th>Rental Expense</th>
                    <th>Paid / Balance</th>
                    <th>Deposit (Separate)</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDirectRentals.map((r) => (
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
                              <Plus size={13} /> Payments &amp; Deposit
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
        </>
      )}

      {showInvoiceModal && (
        <RecordSupplierInvoiceModal
          commitments={activeCommitments}
          initialCommitmentId={invoiceModalCommitmentId ?? undefined}
          authHeaders={authHeaders}
          onSuccess={async (msg) => {
            await loadSupplierPayables();
            onNotify(msg);
          }}
          onClose={() => {
            setShowInvoiceModal(false);
            setInvoiceModalCommitmentId(null);
          }}
        />
      )}

      {detailCommitment && (
        <SupplierCommitmentDetailModal
          commitment={detailCommitment}
          invoices={invoices.filter((i) => i.commitmentId === detailCommitment.id)}
          transactions={transactions.filter((t) => t.commitmentId === detailCommitment.id)}
          canVerify={canRecordOrVerifyInvoice}
          canApprove={canApproveInvoice}
          canPayAndDeposit={canManageFinancePayments}
          authHeaders={authHeaders}
          onSuccess={async (msg) => {
            await loadSupplierPayables();
            onNotify(msg);
          }}
          onClose={() => setDetailCommitmentId(null)}
        />
      )}

      {detailRentalId && (
        <RentalDetailAndPaymentsModal
          rentalId={detailRentalId}
          onClose={() => setDetailRentalId(null)}
        />
      )}
    </section>
  );
}
