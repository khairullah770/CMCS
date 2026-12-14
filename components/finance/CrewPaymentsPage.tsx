"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileCheck2,
  FileText,
  History,
  Landmark,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  TrendingUp,
  Upload,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { Project } from "../../lib/types";
import { PageHeader } from "../common/PageHeader";
import { useCrewWorkspace } from "../../lib/context/CrewContext";
import {
  CrewCurrency,
  CrewPaymentRecord,
  CrewPaymentRecordType,
  ProjectCrewAllocation,
} from "../../lib/crew-types";
import {
  CrewMemberFinancialHistorySummary,
  CrewPayableCommitment,
} from "../../lib/finance-payables-types";
import {
  computeRemainingBillableForAllocation,
  escapeCrewCsvCell,
  formatCrewMoney,
  isAllocationEligibleForFinance,
} from "../../lib/crew-logic";
import { round2 } from "../../lib/finance-payables-logic";

type CrewFinanceSubtab = "ledger" | "commitments" | "history";

function formatDualCurrencyCrew(afn: number, usd: number): string {
  const parts: string[] = [];
  if (Math.abs(afn) > 0.005 || Math.abs(usd) <= 0.005) {
    parts.push(formatCrewMoney(afn, "AFN"));
  }
  if (Math.abs(usd) > 0.005) {
    parts.push(formatCrewMoney(usd, "USD"));
  }
  return parts.join(" · ");
}

function SubmitCrewPaymentModal({
  initialAllocationId,
  initialRecordType,
  onClose,
}: {
  initialAllocationId?: string;
  initialRecordType?: CrewPaymentRecordType;
  onClose: () => void;
}) {
  const { allocations, payments, crewCommitments, submitPaymentRecord } = useCrewWorkspace();

  const commitmentAllocationIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of crewCommitments) {
      if (c.commitmentStatus === "Cancelled") continue;
      if (c.crewAllocationId) ids.add(c.crewAllocationId);
      if (c.projectAllocationId) ids.add(c.projectAllocationId);
    }
    return ids;
  }, [crewCommitments]);

  const eligibleAllocations = useMemo(
    () =>
      allocations
        .filter((a) => {
          const hasCommitment =
            commitmentAllocationIds.has(a.id) ||
            crewCommitments.some(
              (c) =>
                c.commitmentStatus !== "Cancelled" &&
                c.projectId === a.projectId &&
                c.staffId === a.staffId,
            );
          return isAllocationEligibleForFinance(a, hasCommitment);
        })
        .map((a) => ({
          allocation: a,
          allowance: computeRemainingBillableForAllocation(a, payments),
        }))
        .filter((entry) => entry.allowance.remainingBillable > 0.005),
    [allocations, commitmentAllocationIds, crewCommitments, payments],
  );

  const defaultAllocationId =
    (initialAllocationId &&
      eligibleAllocations.find((e) => e.allocation.id === initialAllocationId)?.allocation.id) ||
    eligibleAllocations[0]?.allocation.id ||
    "";

  const [allocationId, setAllocationId] = useState<string>(defaultAllocationId);
  const [recordType, setRecordType] = useState<CrewPaymentRecordType>(
    initialRecordType ?? "External Invoice",
  );
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [documentDate, setDocumentDate] = useState(new Date().toISOString().slice(0, 10));
  const [requestedAmount, setRequestedAmount] = useState<number>(
    eligibleAllocations.find((e) => e.allocation.id === defaultAllocationId)?.allowance
      .remainingBillable ?? 0,
  );
  const [attachmentName, setAttachmentName] = useState("");
  const [attachmentData, setAttachmentData] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const selectedEntry = useMemo(
    () => eligibleAllocations.find((e) => e.allocation.id === allocationId) ?? null,
    [allocationId, eligibleAllocations],
  );

  const handleAllocationChange = (nextId: string) => {
    setAllocationId(nextId);
    const next = eligibleAllocations.find((e) => e.allocation.id === nextId);
    if (next) {
      setRequestedAmount(next.allowance.remainingBillable);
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
    if (!selectedEntry) {
      setError("Select an eligible approved or completed crew allocation first.");
      return;
    }
    if (recordType === "External Invoice" && !invoiceNumber.trim()) {
      setError("External Invoice submissions require an Invoice Number.");
      return;
    }
    setSaving(true);
    const res = await submitPaymentRecord({
      allocationId: selectedEntry.allocation.id,
      recordType,
      invoiceNumber: recordType === "External Invoice" ? invoiceNumber.trim() : "",
      documentDate,
      requestedAmount: Number(requestedAmount),
      attachmentName,
      attachmentData,
      notes: notes.trim(),
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onClose();
  };

  return (
    <div className="modal-backdrop crew-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal staff-modal crew-unified-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="crew-modal-title-group">
            <span className="eyebrow">FINANCE / FREELANCER &amp; CREW PAYABLES</span>
            <h2>Submit Invoice, Payment Voucher, or Advance</h2>
          </div>
          <button
            type="button"
            className="icon-button crew-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="staff-modal-form">
          <div className="crew-modal-body">
            {error && <div className="crew-form-alert is-error">{error}</div>}

            <div className="crew-form-alert is-info">
              <ShieldCheck size={16} />
              <div>
                <strong>Approved Project &amp; Overbilling Controls</strong>
                <p>
                  Only crew allocations linked to Approved projects (or Completed assignments) with remaining agreed fee balance are eligible. Draft/unapproved projects cannot be billed, and submissions enter Pending Verification.
                </p>
              </div>
            </div>

            {eligibleAllocations.length === 0 ? (
              <div className="empty-state">
                <FileCheck2 size={26} />
                <h3>No unbilled approved crew allocations</h3>
                <p>
                  Approve a production project with Freelancer/External Crew allocations (or mark an allocation Completed) to submit invoices, payment vouchers, or crew advances.
                </p>
              </div>
            ) : (
              <>
                <label>
                  Approved Project Crew Allocation *
                  <select
                    value={allocationId}
                    onChange={(e) => handleAllocationChange(e.target.value)}
                  >
                    {eligibleAllocations.map(({ allocation, allowance }) => (
                      <option key={allocation.id} value={allocation.id}>
                        {allocation.allocationCode} · {allocation.staffName} ({allocation.staffType}) —{" "}
                        {allocation.projectName} · Remaining:{" "}
                        {formatCrewMoney(allowance.remainingBillable, allocation.currency)} of{" "}
                        {formatCrewMoney(allowance.totalAgreed, allocation.currency)}
                      </option>
                    ))}
                  </select>
                </label>

                {selectedEntry && (
                  <div className="crew-fee-preview-strip">
                    <div>
                      <small>Linked Allocation Agreement</small>
                      <strong>
                        {selectedEntry.allocation.staffName} ({selectedEntry.allocation.staffCode}) —{" "}
                        {selectedEntry.allocation.responsibility}
                      </strong>
                    </div>
                    <div className="crew-fee-preview-math">
                      <span>
                        Agreed:{" "}
                        {formatCrewMoney(
                          selectedEntry.allowance.totalAgreed,
                          selectedEntry.allocation.currency,
                        )}{" "}
                        · Already Requested:{" "}
                        {formatCrewMoney(
                          selectedEntry.allowance.alreadySubmitted,
                          selectedEntry.allocation.currency,
                        )}
                      </span>
                      <b>
                        Remaining Billable:{" "}
                        {formatCrewMoney(
                          selectedEntry.allowance.remainingBillable,
                          selectedEntry.allocation.currency,
                        )}
                      </b>
                    </div>
                  </div>
                )}

                <div className="staff-form-grid">
                  <label>
                    Payable Document Type *
                    <select
                      value={recordType}
                      onChange={(e) => setRecordType(e.target.value as CrewPaymentRecordType)}
                    >
                      <option value="External Invoice">External Invoice (Crew / Vendor)</option>
                      <option value="Payment Voucher">Internal Payment Voucher (No Invoice)</option>
                      <option value="Advance">Crew Advance Request (Against Agreed Fee)</option>
                    </select>
                  </label>

                  {recordType === "External Invoice" ? (
                    <label>
                      External Invoice Number *
                      <input
                        required
                        value={invoiceNumber}
                        onChange={(e) => setInvoiceNumber(e.target.value)}
                        placeholder="e.g. EXT-FA-2026-015"
                      />
                    </label>
                  ) : (
                    <label>
                      System Reference Code
                      <input
                        disabled
                        value={
                          recordType === "Advance"
                            ? "Auto-generated (CADV-xxxx)"
                            : "Auto-generated (CVOU-xxxx)"
                        }
                      />
                    </label>
                  )}

                  <label>
                    Document Date *
                    <input
                      type="date"
                      required
                      value={documentDate}
                      onChange={(e) => setDocumentDate(e.target.value)}
                    />
                  </label>

                  <label>
                    Amount ({selectedEntry?.allocation.currency ?? "AFN"}) *
                    <input
                      type="number"
                      required
                      min={0.01}
                      step="any"
                      max={selectedEntry?.allowance.remainingBillable}
                      value={requestedAmount}
                      onChange={(e) => setRequestedAmount(Number(e.target.value) || 0)}
                    />
                  </label>
                </div>

                <div className="staff-form-grid two">
                  <div className="crew-field-group">
                    <span className="crew-field-label">Supporting Document / Scan</span>
                    <div className="crew-upload-actions">
                      <label className="button button-secondary staff-upload-button">
                        <Upload size={14} />
                        <span>{attachmentName ? "Replace File" : "Upload Attachment"}</span>
                        <input type="file" hidden onChange={handleAttachment} />
                      </label>
                      {attachmentName && <span className="crew-doc-ref">{attachmentName}</span>}
                    </div>
                  </div>
                  <label>
                    Notes / Purpose
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={
                        recordType === "Advance"
                          ? "Mobilization / travel advance terms against project fee..."
                          : "Deliverable sign-off notes, banking instructions..."
                      }
                    />
                  </label>
                </div>
              </>
            )}
          </div>

          <div className="modal-actions">
            <button type="button" className="button button-secondary" onClick={onClose}>
              Cancel
            </button>
            {eligibleAllocations.length > 0 && (
              <button type="submit" className="button button-primary" disabled={saving}>
                {saving
                  ? "Submitting..."
                  : recordType === "External Invoice"
                    ? "Record External Invoice"
                    : recordType === "Advance"
                      ? "Submit Crew Advance"
                      : "Issue Payment Voucher"}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

function RecordSettlementModal({
  record,
  onClose,
}: {
  record: CrewPaymentRecord;
  onClose: () => void;
}) {
  const { processPaymentAction } = useCrewWorkspace();
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState<number>(record.outstandingAmount);
  const [paymentMethod, setPaymentMethod] = useState("Bank Transfer");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [receiptName, setReceiptName] = useState("");
  const [receiptData, setReceiptData] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleReceipt = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError("Receipt file must be smaller than 3 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setReceiptName(file.name);
        setReceiptData(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (amount <= 0) {
      setError("Payment amount must be greater than zero.");
      return;
    }
    if (amount > record.outstandingAmount + 0.005) {
      setError(
        `Payment exceeds outstanding balance (${formatCrewMoney(record.outstandingAmount, record.currency)}).`,
      );
      return;
    }
    setSaving(true);
    const res = await processPaymentAction(record.id, {
      action: "record_payment",
      paymentDate,
      amount: Number(amount),
      paymentMethod,
      referenceNumber: referenceNumber.trim(),
      receiptName,
      receiptData,
      notes: notes.trim(),
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onClose();
  };

  return (
    <div className="modal-backdrop crew-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal staff-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="crew-modal-title-group">
            <span className="eyebrow">SETTLEMENT / PARTIAL OR FULL PAYMENT</span>
            <h2>
              Record Payment · {record.recordCode} ({record.recordType})
            </h2>
          </div>
          <button
            type="button"
            className="icon-button crew-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="staff-modal-form">
          <div className="crew-modal-body">
            {error && <div className="crew-form-alert is-error">{error}</div>}

            <div className="crew-fee-preview-strip">
              <div>
                <small>
                  {record.staffName} · {record.projectName}
                </small>
                <strong>
                  Approved: {formatCrewMoney(record.approvedAmount, record.currency)} · Paid:{" "}
                  {formatCrewMoney(record.paidAmount, record.currency)}
                </strong>
              </div>
              <div className="crew-fee-preview-math">
                <span>Current Status: {record.paymentStatus}</span>
                <b>
                  Outstanding Balance: {formatCrewMoney(record.outstandingAmount, record.currency)}
                </b>
              </div>
            </div>

            <div className="staff-form-grid">
              <label>
                Payment Date *
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                />
              </label>
              <label>
                Payment Amount ({record.currency}) *
                <input
                  type="number"
                  required
                  min={0.01}
                  step="any"
                  max={record.outstandingAmount}
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value) || 0)}
                />
              </label>
              <label>
                Payment Method *
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash Disbursement</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Mobile Money">Mobile Money</option>
                </select>
              </label>
              <label>
                Transaction Reference
                <input
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="e.g. AIB-TX-90112"
                />
              </label>
            </div>

            <div className="staff-form-grid two">
              <div className="crew-field-group">
                <span className="crew-field-label">Payment Receipt / Slip</span>
                <div className="crew-upload-actions">
                  <label className="button button-secondary staff-upload-button">
                    <Upload size={14} />
                    <span>{receiptName ? "Replace Receipt" : "Upload Receipt"}</span>
                    <input type="file" hidden onChange={handleReceipt} />
                  </label>
                  {receiptName && <span className="crew-doc-ref">{receiptName}</span>}
                </div>
              </div>
              <label>
                Payment Notes
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Tranche notes, bank confirmation..."
                />
              </label>
            </div>
          </div>

          <div className="modal-actions">
            <button type="button" className="button button-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button button-primary" disabled={saving}>
              {saving
                ? "Recording..."
                : amount >= record.outstandingAmount - 0.005
                  ? "Settle Full Balance"
                  : "Record Partial Payment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PaymentDetailModal({
  record,
  onClose,
  onOpenSettle,
}: {
  record: CrewPaymentRecord;
  onClose: () => void;
  onOpenSettle: () => void;
}) {
  const {
    canVerifyCrewPayments,
    canApproveCrewPayments,
    canRecordSettlements,
    processPaymentAction,
  } = useCrewWorkspace();

  const [actionError, setActionError] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectBox, setShowRejectBox] = useState<"verify" | "approve" | null>(null);
  const [approveAmount, setApproveAmount] = useState<number>(record.requestedAmount);
  const [busy, setBusy] = useState(false);

  const handleVerify = async () => {
    setBusy(true);
    setActionError("");
    const res = await processPaymentAction(record.id, { action: "verify" });
    setBusy(false);
    if (!res.ok) setActionError(res.error);
  };

  const handleApprove = async () => {
    setBusy(true);
    setActionError("");
    const res = await processPaymentAction(record.id, {
      action: "approve",
      approvedAmount: approveAmount,
    });
    setBusy(false);
    if (!res.ok) setActionError(res.error);
  };

  const handleReject = async () => {
    if (!rejectReason.trim()) {
      setActionError("Provide a rejection reason.");
      return;
    }
    setBusy(true);
    setActionError("");
    const res = await processPaymentAction(record.id, {
      action: showRejectBox === "verify" ? "reject_verification" : "reject_approval",
      reason: rejectReason.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      setActionError(res.error);
      return;
    }
    setShowRejectBox(null);
  };

  return (
    <div className="modal-backdrop crew-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal staff-modal crew-unified-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="crew-modal-title-group">
            <span className="eyebrow">
              {record.recordCode} · {record.recordType.toUpperCase()}
            </span>
            <h2>
              {record.staffName} — {record.projectName}
            </h2>
          </div>
          <button
            type="button"
            className="icon-button crew-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="staff-modal-form">
          <div className="crew-modal-body">
            {actionError && <div className="crew-form-alert is-error">{actionError}</div>}

            <div className="crew-detail-grid">
              <div>
                <small>Staff Member</small>
                <strong>
                  {record.staffName} ({record.staffCode})
                </strong>
                <span>
                  {record.staffType} · {record.staffDesignation}
                </span>
              </div>
              <div>
                <small>Linked Allocation &amp; Project</small>
                <strong>
                  {record.allocationCode} · {record.projectId}
                </strong>
                <span>{record.responsibility}</span>
              </div>
              <div>
                <small>Document &amp; Date</small>
                <strong>
                  {record.recordType === "External Invoice"
                    ? `Invoice #${record.invoiceNumber}`
                    : `${record.recordType} ${record.recordCode}`}
                </strong>
                <span>Issued {record.documentDate}</span>
              </div>
              <div>
                <small>Verification &amp; Approval</small>
                <strong>
                  {record.verificationStatus} / {record.approvalStatus}
                </strong>
                <span>
                  {record.approvedBy
                    ? `Approved by ${record.approvedBy}`
                    : record.verifiedBy
                      ? `Verified by ${record.verifiedBy}`
                      : `Submitted by ${record.submittedBy}`}
                </span>
              </div>
            </div>

            <div className="crew-finance-currency-card">
              <div className="crew-finance-metrics">
                <div>
                  <small>Agreed Allocation Fee</small>
                  <strong>{formatCrewMoney(record.allocationTotalFee, record.currency)}</strong>
                </div>
                <div>
                  <small>Requested / Approved</small>
                  <strong>
                    {formatCrewMoney(record.requestedAmount, record.currency)} /{" "}
                    {record.approvalStatus === "Approved"
                      ? formatCrewMoney(record.approvedAmount, record.currency)
                      : "Pending"}
                  </strong>
                </div>
                <div>
                  <small>Paid to Date</small>
                  <strong className="is-paid">
                    {formatCrewMoney(record.paidAmount, record.currency)}
                  </strong>
                </div>
                <div>
                  <small>Outstanding ({record.paymentStatus})</small>
                  <strong className={record.outstandingAmount > 0 ? "is-due" : ""}>
                    {formatCrewMoney(record.outstandingAmount, record.currency)}
                  </strong>
                </div>
              </div>
            </div>

            {record.rejectionReason && (
              <div className="crew-form-alert is-error">
                <AlertTriangle size={15} />
                <div>
                  <strong>Rejected</strong>
                  <p>{record.rejectionReason}</p>
                </div>
              </div>
            )}

            {showRejectBox && (
              <div className="crew-reject-panel">
                <label>
                  Rejection Reason *
                  <textarea
                    rows={2}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Specify discrepancy or missing deliverables..."
                  />
                </label>
                <div className="crew-row-actions">
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setShowRejectBox(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={busy}
                    onClick={handleReject}
                  >
                    Confirm Rejection
                  </button>
                </div>
              </div>
            )}

            <div className="crew-workflow-bar">
              {record.verificationStatus === "Pending Verification" && canVerifyCrewPayments && (
                <>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={busy}
                    onClick={handleVerify}
                  >
                    <CheckCircle2 size={14} /> Verify Document
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={busy}
                    onClick={() => setShowRejectBox("verify")}
                  >
                    <XCircle size={14} /> Reject Verification
                  </button>
                </>
              )}

              {record.verificationStatus === "Verified" &&
                record.approvalStatus === "Pending Approval" &&
                canApproveCrewPayments && (
                  <>
                    <label className="crew-inline-amount">
                      Approved ({record.currency}):
                      <input
                        type="number"
                        min={0.01}
                        max={record.requestedAmount}
                        step="any"
                        value={approveAmount}
                        onChange={(e) => setApproveAmount(Number(e.target.value) || 0)}
                      />
                    </label>
                    <button
                      type="button"
                      className="button button-primary"
                      disabled={busy}
                      onClick={handleApprove}
                    >
                      <ShieldCheck size={14} /> Approve Payment
                    </button>
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={busy}
                      onClick={() => setShowRejectBox("approve")}
                    >
                      <XCircle size={14} /> Reject Approval
                    </button>
                  </>
                )}

              {record.approvalStatus === "Approved" &&
                record.paymentStatus !== "Paid" &&
                canRecordSettlements && (
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={onOpenSettle}
                  >
                    <CreditCard size={14} /> Record Partial / Full Payment
                  </button>
                )}
            </div>

            <section className="crew-detail-section">
              <div className="crew-detail-heading">
                <strong>
                  <History size={13} /> Payment &amp; Settlement History ({record.transactions.length})
                </strong>
              </div>
              {record.transactions.length > 0 ? (
                <div className="crew-history-table-wrap">
                  <table className="crew-history-table">
                    <thead>
                      <tr>
                        <th>Tx Code</th>
                        <th>Payment Date</th>
                        <th>Amount</th>
                        <th>Method</th>
                        <th>Reference</th>
                        <th>Recorded By</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {record.transactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="mono-cell">{tx.transactionCode}</td>
                          <td className="mono-cell">{tx.paymentDate}</td>
                          <td className="mono-cell">
                            <strong>{formatCrewMoney(tx.amount, tx.currency)}</strong>
                          </td>
                          <td>{tx.paymentMethod}</td>
                          <td className="mono-cell">{tx.referenceNumber || "—"}</td>
                          <td>{tx.recordedBy}</td>
                          <td>{tx.notes || tx.receiptName || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="crew-muted-note">No payment settlements recorded yet.</p>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function CrewMemberHistoryModal({
  history,
  onClose,
}: {
  history: CrewMemberFinancialHistorySummary;
  onClose: () => void;
}) {
  return (
    <div className="modal-backdrop crew-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal staff-modal crew-unified-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="crew-modal-title-group">
            <span className="eyebrow">
              {history.staffCode} · {history.staffType.toUpperCase()} · CROSS-PROJECT LEDGER
            </span>
            <h2>
              {history.staffName} — {history.staffDesignation}
            </h2>
          </div>
          <button
            type="button"
            className="icon-button crew-modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="staff-modal-form">
          <div className="crew-modal-body">
            {history.byCurrency.length === 0 ? (
              <div className="empty-state">
                <History size={24} />
                <p>No approved project commitments or payment records for this crew member yet.</p>
              </div>
            ) : (
              history.byCurrency.map((cur) => (
                <div key={cur.currency} className="crew-finance-currency-card">
                  <div className="crew-finance-currency-title">
                    <strong>{cur.currency} Portfolio Summary</strong>
                    <small>
                      {history.projectCount} project(s) · {history.recordCount} payable document(s)
                    </small>
                  </div>
                  <div className="crew-finance-metrics">
                    <div>
                      <small>Agreed Project Fees</small>
                      <strong>{formatCrewMoney(cur.agreedFees, cur.currency)}</strong>
                    </div>
                    <div>
                      <small>Approved Payables</small>
                      <strong>{formatCrewMoney(cur.approvedPayables, cur.currency)}</strong>
                    </div>
                    <div>
                      <small>Advances Paid</small>
                      <strong>{formatCrewMoney(cur.advancesPaid, cur.currency)}</strong>
                    </div>
                    <div>
                      <small>Total Settled</small>
                      <strong className="is-paid">{formatCrewMoney(cur.totalPaid, cur.currency)}</strong>
                    </div>
                    <div>
                      <small>Approved Balance Due</small>
                      <strong className={cur.outstandingApproved > 0 ? "is-due" : ""}>
                        {formatCrewMoney(cur.outstandingApproved, cur.currency)}
                      </strong>
                    </div>
                    <div>
                      <small>Unbilled Agreed Fee</small>
                      <strong>{formatCrewMoney(cur.unbilledAgreed, cur.currency)}</strong>
                    </div>
                  </div>
                </div>
              ))
            )}

            <section className="crew-detail-section">
              <div className="crew-detail-heading">
                <strong>Project Commitments &amp; Document History ({history.items.length})</strong>
              </div>
              {history.items.length === 0 ? (
                <p className="crew-muted-note">No project commitments recorded yet.</p>
              ) : (
                <div className="crew-history-cards">
                  {history.items.map((item) => (
                    <article key={item.commitmentId} className="crew-history-card">
                      <div className="crew-history-card-top">
                        <div className="crew-history-card-title">
                          <div className="crew-history-card-code-row">
                            <span className="crew-history-code">{item.commitmentCode}</span>
                            <span className="crew-history-project-id">
                              {item.projectId} · {item.allocationCode}
                            </span>
                          </div>
                          <strong>{item.projectName}</strong>
                          <p>
                            {item.responsibility} · {item.startDate} → {item.endDate} · {item.paymentModel}
                          </p>
                        </div>
                        <div className="crew-history-card-badges">
                          <span
                            className={`crew-pill is-${item.paymentStatus.toLowerCase().replace(/\s+/g, "-")}`}
                          >
                            {item.paymentStatus}
                          </span>
                        </div>
                      </div>

                      <div className="crew-history-card-meta">
                        <div>
                          <small>Agreed Fee</small>
                          <strong>{formatCrewMoney(item.agreedFee, item.currency)}</strong>
                        </div>
                        <div>
                          <small>Approved / Paid (Adv: {formatCrewMoney(item.advancesPaid, item.currency)})</small>
                          <strong>
                            {formatCrewMoney(item.approvedPayable, item.currency)} /{" "}
                            {formatCrewMoney(item.totalPaid, item.currency)}
                          </strong>
                        </div>
                        <div>
                          <small>Approved Outstanding</small>
                          <strong>{formatCrewMoney(item.outstandingApproved, item.currency)}</strong>
                        </div>
                      </div>

                      {item.records.length > 0 && (
                        <div className="crew-history-table-wrap">
                          <table className="crew-history-table">
                            <thead>
                              <tr>
                                <th>Code</th>
                                <th>Type</th>
                                <th>Date</th>
                                <th>Approved</th>
                                <th>Paid</th>
                                <th>Outstanding</th>
                                <th>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {item.records.map((rec) => (
                                <tr key={rec.id}>
                                  <td className="mono-cell">{rec.recordCode}</td>
                                  <td>
                                    {rec.recordType}
                                    {rec.invoiceNumber ? ` · #${rec.invoiceNumber}` : ""}
                                  </td>
                                  <td className="mono-cell">{rec.documentDate}</td>
                                  <td className="mono-cell">
                                    {rec.approvalStatus === "Approved"
                                      ? formatCrewMoney(rec.approvedAmount, rec.currency)
                                      : `Req ${formatCrewMoney(rec.requestedAmount, rec.currency)}`}
                                  </td>
                                  <td className="mono-cell">
                                    {formatCrewMoney(rec.paidAmount, rec.currency)}
                                  </td>
                                  <td className="mono-cell">
                                    {formatCrewMoney(rec.outstandingAmount, rec.currency)}
                                  </td>
                                  <td>
                                    {rec.approvalStatus} / {rec.paymentStatus}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CrewPaymentsPage({
  projects,
  onNotify,
}: {
  projects: Project[];
  onNotify?: (message: string) => void;
}) {
  const {
    staff,
    payments,
    allocations,
    crewCommitments,
    crewFinancialHistory,
    canSubmitCrewPayments,
    canVerifyCrewPayments,
    canApproveCrewPayments,
    canRecordSettlements,
    processPaymentAction,
    refreshWorkspace,
  } = useCrewWorkspace();

  const [subtab, setSubtab] = useState<CrewFinanceSubtab>("ledger");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"All" | CrewPaymentRecordType>("All");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [staffFilter, setStaffFilter] = useState<string>("All");
  const [projectFilter, setProjectFilter] = useState<string>("All");
  const [currencyFilter, setCurrencyFilter] = useState<"All" | CrewCurrency>("All");
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitInitialAllocId, setSubmitInitialAllocId] = useState<string | undefined>(undefined);
  const [submitInitialType, setSubmitInitialType] = useState<CrewPaymentRecordType | undefined>(
    undefined,
  );
  const [detailRecordId, setDetailRecordId] = useState<string | null>(null);
  const [settleRecordId, setSettleRecordId] = useState<string | null>(null);
  const [historyStaffId, setHistoryStaffId] = useState<string | null>(null);

  useEffect(() => {
    refreshWorkspace();
  }, [projects, refreshWorkspace]);

  const activeCommitments = useMemo(
    () => crewCommitments.filter((c) => c.commitmentStatus !== "Cancelled"),
    [crewCommitments],
  );

  const commitmentAllocationIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of activeCommitments) {
      if (c.crewAllocationId) ids.add(c.crewAllocationId);
      if (c.projectAllocationId) ids.add(c.projectAllocationId);
    }
    return ids;
  }, [activeCommitments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (typeFilter !== "All" && p.recordType !== typeFilter) return false;
      if (staffFilter !== "All" && p.staffId !== staffFilter) return false;
      if (projectFilter !== "All" && p.projectId !== projectFilter) return false;
      if (currencyFilter !== "All" && p.currency !== currencyFilter) return false;
      if (statusFilter !== "All") {
        if (statusFilter === "Pending Verification" && p.verificationStatus !== "Pending Verification") {
          return false;
        }
        if (
          statusFilter === "Awaiting Approval" &&
          !(p.verificationStatus === "Verified" && p.approvalStatus === "Pending Approval")
        ) {
          return false;
        }
        if (
          statusFilter === "Rejected" &&
          p.approvalStatus !== "Rejected" &&
          p.verificationStatus !== "Rejected"
        ) {
          return false;
        }
        if (
          ["Unpaid", "Partially Paid", "Paid"].includes(statusFilter) &&
          (p.approvalStatus !== "Approved" || p.paymentStatus !== statusFilter)
        ) {
          return false;
        }
      }
      if (
        q &&
        !`${p.recordCode} ${p.invoiceNumber} ${p.staffName} ${p.staffCode} ${p.projectName} ${p.allocationCode}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [currencyFilter, payments, projectFilter, search, staffFilter, statusFilter, typeFilter]);

  const filteredCommitments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeCommitments.filter((c) => {
      if (staffFilter !== "All" && c.staffId !== staffFilter) return false;
      if (projectFilter !== "All" && c.projectId !== projectFilter) return false;
      if (currencyFilter !== "All" && c.currency !== currencyFilter) return false;
      if (
        ["Unpaid", "Partially Paid", "Paid"].includes(statusFilter) &&
        c.paymentStatus !== statusFilter
      ) {
        return false;
      }
      if (
        q &&
        !`${c.commitmentCode} ${c.allocationCode} ${c.staffName} ${c.staffCode} ${c.projectId} ${c.projectName} ${c.responsibility}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeCommitments, currencyFilter, projectFilter, search, staffFilter, statusFilter]);

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return crewFinancialHistory.filter((h) => {
      if (staffFilter !== "All" && h.staffId !== staffFilter) return false;
      if (
        q &&
        !`${h.staffCode} ${h.staffName} ${h.staffType} ${h.staffDesignation}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [crewFinancialHistory, search, staffFilter]);

  const totals = useMemo(() => {
    const sumCurrency = (currency: CrewCurrency) => {
      const commList = activeCommitments.filter((c) => c.currency === currency);
      const agreedFees = round2(commList.reduce((s, c) => s + c.agreedFee, 0));

      const approvedList = payments.filter(
        (p) => p.currency === currency && p.approvalStatus === "Approved",
      );
      const approved = round2(approvedList.reduce((s, p) => s + p.approvedAmount, 0));
      const paid = round2(approvedList.reduce((s, p) => s + p.paidAmount, 0));
      const advancesPaid = round2(
        approvedList
          .filter((p) => p.recordType === "Advance")
          .reduce((s, p) => s + p.paidAmount, 0),
      );
      const outstanding = round2(approvedList.reduce((s, p) => s + p.outstandingAmount, 0));
      return { agreedFees, approved, paid, advancesPaid, outstanding };
    };
    const afn = sumCurrency("AFN");
    const usd = sumCurrency("USD");
    const pendingReview = payments.filter(
      (p) =>
        p.verificationStatus === "Pending Verification" ||
        (p.verificationStatus === "Verified" && p.approvalStatus === "Pending Approval"),
    ).length;
    const eligibleToBill = allocations.filter((a) => {
      const hasComm =
        commitmentAllocationIds.has(a.id) ||
        activeCommitments.some(
          (c) => c.projectId === a.projectId && c.staffId === a.staffId,
        );
      return (
        isAllocationEligibleForFinance(a, hasComm) &&
        computeRemainingBillableForAllocation(a, payments).remainingBillable > 0.005
      );
    }).length;
    return { afn, usd, pendingReview, eligibleToBill };
  }, [activeCommitments, allocations, commitmentAllocationIds, payments]);

  const detailRecord = useMemo(
    () => payments.find((p) => p.id === detailRecordId) ?? null,
    [detailRecordId, payments],
  );
  const settleRecord = useMemo(
    () => payments.find((p) => p.id === settleRecordId) ?? null,
    [payments, settleRecordId],
  );
  const selectedHistory = useMemo(
    () => crewFinancialHistory.find((h) => h.staffId === historyStaffId) ?? null,
    [crewFinancialHistory, historyStaffId],
  );

  const openSubmitModal = (allocId?: string, type?: CrewPaymentRecordType) => {
    setSubmitInitialAllocId(allocId);
    setSubmitInitialType(type);
    setShowSubmitModal(true);
  };

  const resolveLinkedAllocationId = (commitment: CrewPayableCommitment): string | undefined => {
    const match = allocations.find(
      (a) =>
        a.id === commitment.crewAllocationId ||
        a.id === commitment.projectAllocationId ||
        (a.projectId === commitment.projectId && a.staffId === commitment.staffId),
    );
    return match?.id;
  };

  const exportCsv = () => {
    const headers = [
      "Record Code",
      "Document Type",
      "Invoice Number",
      "Document Date",
      "Staff Code",
      "Staff Name",
      "Staff Type",
      "Project",
      "Allocation Code",
      "Currency",
      "Requested Amount",
      "Approved Amount",
      "Paid Amount",
      "Outstanding Amount",
      "Verification",
      "Approval",
      "Payment Status",
    ];
    const rows = filtered.map((p) => [
      p.recordCode,
      p.recordType,
      p.invoiceNumber || p.recordType,
      p.documentDate,
      p.staffCode,
      p.staffName,
      p.staffType,
      p.projectName,
      p.allocationCode,
      p.currency,
      p.requestedAmount,
      p.approvedAmount,
      p.paidAmount,
      p.outstandingAmount,
      p.verificationStatus,
      p.approvalStatus,
      p.paymentStatus,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCrewCsvCell(cell)).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cmcs-freelancer-crew-payments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.("Exported Freelancer & Crew Payments ledger.");
  };

  return (
    <section className="page-section eqp-workspace crew-finance-page">
      <PageHeader
        eyebrow="FINANCE / FREELANCER & EXTERNAL CREW PAYABLES"
        title="Freelancer & External Crew Payables"
        copy="Project-linked crew payable commitments, advances, external invoices, internal payment vouchers, partial settlements, and cross-project crew financial history."
        action={canSubmitCrewPayments ? "Submit Invoice / Voucher / Advance" : undefined}
        onAction={() => openSubmitModal()}
      />

      <div className="eqp-kpi-grid">
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Approved Project Commitments</span>
            <span className="eqp-kpi-icon eqp-icon-blue">
              <Landmark size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">
            {formatDualCurrencyCrew(totals.afn.agreedFees, totals.usd.agreedFees)}
          </div>
          <div className="eqp-kpi-sub">
            {activeCommitments.length} approved crew commitment(s) · {totals.eligibleToBill} unbilled
          </div>
        </div>

        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Approved Payables</span>
            <span className="eqp-kpi-icon eqp-icon-indigo">
              <FileText size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">
            {formatDualCurrencyCrew(totals.afn.approved, totals.usd.approved)}
          </div>
          <div className="eqp-kpi-sub">
            {totals.pendingReview} document(s) pending verification or approval
          </div>
        </div>

        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Total Settled (Incl. Advances)</span>
            <span className="eqp-kpi-icon eqp-icon-green">
              <TrendingUp size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">
            {formatDualCurrencyCrew(totals.afn.paid, totals.usd.paid)}
          </div>
          <div className="eqp-kpi-sub">
            Advances paid: {formatDualCurrencyCrew(totals.afn.advancesPaid, totals.usd.advancesPaid)}
          </div>
        </div>

        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Outstanding Approved Balance</span>
            <span className="eqp-kpi-icon eqp-icon-amber">
              <CreditCard size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">
            {formatDualCurrencyCrew(totals.afn.outstanding, totals.usd.outstanding)}
          </div>
          <div className="eqp-kpi-sub">Approved crew payables awaiting partial or full payout</div>
        </div>
      </div>

      <div className="eqp-subnav" role="tablist" aria-label="Freelancer and crew payable sections">
        <button
          type="button"
          role="tab"
          aria-selected={subtab === "ledger"}
          className={`eqp-subnav-tab ${subtab === "ledger" ? "selected" : ""}`}
          onClick={() => setSubtab("ledger")}
        >
          <Receipt size={14} />
          <span>Invoices, Vouchers &amp; Advances</span>
          <span className="eqp-tab-count">{payments.length}</span>
        </button>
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
          aria-selected={subtab === "history"}
          className={`eqp-subnav-tab ${subtab === "history" ? "selected" : ""}`}
          onClick={() => setSubtab("history")}
        >
          <Users size={14} />
          <span>Crew Financial History</span>
          <span className="eqp-tab-count">{crewFinancialHistory.length}</span>
        </button>
      </div>

      <div className="crew-toolbar crew-finance-toolbar panel">
        <label className="inline-search">
          <Search size={14} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search record, invoice #, commitment, crew name or project..."
          />
        </label>
        {subtab === "ledger" && (
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as "All" | CrewPaymentRecordType)}
            aria-label="Filter by document type"
          >
            <option value="All">All Document Types</option>
            <option value="External Invoice">External Invoices</option>
            <option value="Payment Voucher">Internal Payment Vouchers</option>
            <option value="Advance">Crew Advances</option>
          </select>
        )}
        {subtab !== "history" && (
          <>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by payment status"
            >
              <option value="All">All Statuses</option>
              {subtab === "ledger" && (
                <>
                  <option value="Pending Verification">Pending Verification</option>
                  <option value="Awaiting Approval">Verified (Awaiting Approval)</option>
                </>
              )}
              <option value="Unpaid">Unpaid</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Paid">Paid (Settled)</option>
              {subtab === "ledger" && <option value="Rejected">Rejected</option>}
            </select>
            <select
              value={currencyFilter}
              onChange={(e) => setCurrencyFilter(e.target.value as "All" | CrewCurrency)}
              aria-label="Filter by currency"
            >
              <option value="All">All Currencies</option>
              <option value="AFN">AFN</option>
              <option value="USD">USD</option>
            </select>
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              aria-label="Filter by project"
            >
              <option value="All">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} · {p.name}
                </option>
              ))}
            </select>
          </>
        )}
        <select
          value={staffFilter}
          onChange={(e) => setStaffFilter(e.target.value)}
          aria-label="Filter by staff"
        >
          <option value="All">All Crew &amp; Freelancers</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.staffCode} · {s.fullName}
            </option>
          ))}
        </select>
        <button type="button" className="button button-secondary" onClick={exportCsv}>
          <Download size={14} /> Export CSV
        </button>
      </div>

      {subtab === "ledger" && (
        <div className="panel">
          {filtered.length > 0 ? (
            <div className="crew-history-table-wrap">
              <table className="crew-history-table">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Crew &amp; Project</th>
                    <th>Review Status</th>
                    <th>Requested / Approved</th>
                    <th>Settlement</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((rec) => {
                    const pct =
                      rec.approvedAmount > 0
                        ? Math.min(100, Math.round((rec.paidAmount / rec.approvedAmount) * 100))
                        : 0;
                    return (
                      <tr key={rec.id}>
                        <td>
                          <strong className="mono-cell">{rec.recordCode}</strong>
                          <small>
                            {rec.recordType}
                            {rec.invoiceNumber ? ` · #${rec.invoiceNumber}` : ""}
                          </small>
                          <small className="mono-cell">{rec.documentDate}</small>
                        </td>
                        <td>
                          <strong>{rec.staffName}</strong>
                          <small>
                            {rec.staffCode} · {rec.staffType} · {rec.staffDesignation}
                          </small>
                          <small>
                            {rec.projectName} ({rec.allocationCode})
                          </small>
                        </td>
                        <td>
                          <div className="crew-review-badges">
                            <span
                              className={`crew-pill is-${rec.verificationStatus.toLowerCase().replace(/\s+/g, "-")}`}
                            >
                              {rec.verificationStatus}
                            </span>
                            <span
                              className={`crew-pill is-${rec.approvalStatus.toLowerCase().replace(/\s+/g, "-")}`}
                            >
                              {rec.approvalStatus}
                            </span>
                          </div>
                        </td>
                        <td className="mono-cell">
                          <strong>{formatCrewMoney(rec.requestedAmount, rec.currency)}</strong>
                          <small>
                            {rec.approvalStatus === "Approved"
                              ? `Approved: ${formatCrewMoney(rec.approvedAmount, rec.currency)}`
                              : `Fee Cap: ${formatCrewMoney(rec.allocationTotalFee, rec.currency)}`}
                          </small>
                        </td>
                        <td>
                          <div className="crew-settlement-cell">
                            <span
                              className={`crew-pill is-${rec.paymentStatus.toLowerCase().replace(/\s+/g, "-")}`}
                            >
                              {rec.paymentStatus}
                            </span>
                            <strong className="mono-cell">
                              Paid: {formatCrewMoney(rec.paidAmount, rec.currency)}
                            </strong>
                            <small className="mono-cell">
                              Due: {formatCrewMoney(rec.outstandingAmount, rec.currency)}
                            </small>
                            {rec.approvalStatus === "Approved" && (
                              <div className="crew-progress-track">
                                <span style={{ width: `${pct}%` }} />
                              </div>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="crew-row-actions">
                            <button
                              type="button"
                              className="button button-secondary crew-mini-btn"
                              onClick={() => setDetailRecordId(rec.id)}
                            >
                              <Eye size={12} /> Details
                            </button>
                            <button
                              type="button"
                              className="button button-secondary crew-mini-btn"
                              onClick={() => setHistoryStaffId(rec.staffId)}
                            >
                              <History size={12} /> History
                            </button>
                            {rec.verificationStatus === "Pending Verification" &&
                              canVerifyCrewPayments && (
                                <button
                                  type="button"
                                  className="button button-primary crew-mini-btn"
                                  onClick={() =>
                                    processPaymentAction(rec.id, { action: "verify" })
                                  }
                                >
                                  <CheckCircle2 size={12} /> Verify
                                </button>
                              )}
                            {rec.verificationStatus === "Verified" &&
                              rec.approvalStatus === "Pending Approval" &&
                              canApproveCrewPayments && (
                                <button
                                  type="button"
                                  className="button button-primary crew-mini-btn"
                                  onClick={() =>
                                    processPaymentAction(rec.id, {
                                      action: "approve",
                                      approvedAmount: rec.requestedAmount,
                                    })
                                  }
                                >
                                  <ShieldCheck size={12} /> Approve
                                </button>
                              )}
                            {rec.approvalStatus === "Approved" &&
                              rec.paymentStatus !== "Paid" &&
                              canRecordSettlements && (
                                <button
                                  type="button"
                                  className="button button-primary crew-mini-btn"
                                  onClick={() => setSettleRecordId(rec.id)}
                                >
                                  <Receipt size={12} /> Pay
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
          ) : (
            <div className="empty-state">
              <Receipt size={28} />
              <h3>No Freelancer or External Crew payment records</h3>
              <p>
                Submit an external invoice, internal payment voucher, or crew advance against an approved project commitment.
              </p>
            </div>
          )}
        </div>
      )}

      {subtab === "commitments" && (
        <div className="panel">
          {filteredCommitments.length > 0 ? (
            <div className="crew-history-table-wrap">
              <table className="crew-history-table">
                <thead>
                  <tr>
                    <th>Commitment</th>
                    <th>Crew Member</th>
                    <th>Project &amp; Assignment</th>
                    <th>Agreed Fee</th>
                    <th>Payables &amp; Paid Breakdown</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCommitments.map((c) => {
                    const linkedAllocId = resolveLinkedAllocationId(c);
                    return (
                      <tr key={c.id}>
                        <td>
                          <strong className="mono-cell">{c.commitmentCode}</strong>
                          <small className="mono-cell">
                            {c.allocationCode} · {c.currency}
                          </small>
                        </td>
                        <td>
                          <strong>{c.staffName}</strong>
                          <small>
                            {c.staffCode} · {c.staffType} · {c.staffDesignation}
                          </small>
                        </td>
                        <td>
                          <strong>{c.projectName}</strong>
                          <small>
                            {c.projectId} · {c.responsibility}
                          </small>
                          <small className="mono-cell">
                            {c.startDate} → {c.endDate} · {c.paymentModel}
                          </small>
                        </td>
                        <td className="mono-cell">
                          <strong>{formatCrewMoney(c.agreedFee, c.currency)}</strong>
                          <small>
                            Unbilled: {formatCrewMoney(c.uncommittedFeeRemaining, c.currency)}
                          </small>
                        </td>
                        <td className="mono-cell">
                          <small>
                            Approved: {formatCrewMoney(c.approvedPayable, c.currency)}
                          </small>
                          <small>
                            Advances Paid: {formatCrewMoney(c.advancesPaid, c.currency)} · Vouchers/Inv:{" "}
                            {formatCrewMoney(c.invoicesVouchersPaid, c.currency)}
                          </small>
                          <strong>
                            Total Paid: {formatCrewMoney(c.totalPaid, c.currency)} · Due:{" "}
                            {formatCrewMoney(c.approvedOutstanding, c.currency)}
                          </strong>
                        </td>
                        <td>
                          <div className="crew-review-badges">
                            <span
                              className={`crew-pill is-${c.paymentStatus.toLowerCase().replace(/\s+/g, "-")}`}
                            >
                              {c.paymentStatus}
                            </span>
                            <small>{c.commitmentStatus}</small>
                          </div>
                        </td>
                        <td>
                          <div className="crew-row-actions">
                            {canSubmitCrewPayments &&
                              linkedAllocId &&
                              c.uncommittedFeeRemaining > 0.005 && (
                                <>
                                  <button
                                    type="button"
                                    className="button button-primary crew-mini-btn"
                                    onClick={() => openSubmitModal(linkedAllocId, "External Invoice")}
                                  >
                                    <Plus size={12} /> Invoice / Voucher
                                  </button>
                                  <button
                                    type="button"
                                    className="button button-secondary crew-mini-btn"
                                    onClick={() => openSubmitModal(linkedAllocId, "Advance")}
                                  >
                                    <CreditCard size={12} /> Advance
                                  </button>
                                </>
                              )}
                            <button
                              type="button"
                              className="button button-secondary crew-mini-btn"
                              onClick={() => setHistoryStaffId(c.staffId)}
                            >
                              <History size={12} /> Full History
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              <Landmark size={28} />
              <h3>No approved crew payable commitments</h3>
              <p>
                Draft and unapproved projects do not generate commitments. Once a project with Freelancer or External Crew allocations is Approved, its commitment appears here with 0 paid until invoices, vouchers, or advances are recorded.
              </p>
            </div>
          )}
        </div>
      )}

      {subtab === "history" && (
        <div className="panel">
          {filteredHistory.length > 0 ? (
            <div className="crew-history-table-wrap">
              <table className="crew-history-table">
                <thead>
                  <tr>
                    <th>Crew Member</th>
                    <th>Projects / Docs</th>
                    <th>Agreed Fees (AFN / USD)</th>
                    <th>Advances &amp; Total Paid</th>
                    <th>Approved Balance Due</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredHistory.map((h) => {
                    const afn = h.byCurrency.find((c) => c.currency === "AFN");
                    const usd = h.byCurrency.find((c) => c.currency === "USD");
                    return (
                      <tr key={h.staffId}>
                        <td>
                          <strong>{h.staffName}</strong>
                          <small>
                            {h.staffCode} · {h.staffType} · {h.staffDesignation}
                          </small>
                        </td>
                        <td className="mono-cell">
                          <strong>{h.projectCount} project(s)</strong>
                          <small>{h.recordCount} payable record(s)</small>
                        </td>
                        <td className="mono-cell">
                          {h.byCurrency.length === 0 ? (
                            <span>—</span>
                          ) : (
                            <>
                              {afn && <strong>{formatCrewMoney(afn.agreedFees, "AFN")}</strong>}
                              {usd && <small>{formatCrewMoney(usd.agreedFees, "USD")}</small>}
                            </>
                          )}
                        </td>
                        <td className="mono-cell">
                          {h.byCurrency.length === 0 ? (
                            <span>—</span>
                          ) : (
                            <>
                              {afn && (
                                <strong>
                                  {formatCrewMoney(afn.totalPaid, "AFN")} (Adv:{" "}
                                  {formatCrewMoney(afn.advancesPaid, "AFN")})
                                </strong>
                              )}
                              {usd && (
                                <small>
                                  {formatCrewMoney(usd.totalPaid, "USD")} (Adv:{" "}
                                  {formatCrewMoney(usd.advancesPaid, "USD")})
                                </small>
                              )}
                            </>
                          )}
                        </td>
                        <td className="mono-cell">
                          {h.byCurrency.length === 0 ? (
                            <span>—</span>
                          ) : (
                            <>
                              {afn && (
                                <strong>
                                  {formatCrewMoney(afn.outstandingApproved, "AFN")}
                                </strong>
                              )}
                              {usd && (
                                <small>{formatCrewMoney(usd.outstandingApproved, "USD")}</small>
                              )}
                            </>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="button button-secondary crew-mini-btn"
                            onClick={() => setHistoryStaffId(h.staffId)}
                          >
                            <History size={12} /> View Cross-Project Ledger
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              <Users size={28} />
              <h3>No crew financial history found</h3>
              <p>Select or register Freelancers and External Crew in Resources → Staff.</p>
            </div>
          )}
        </div>
      )}

      {showSubmitModal && (
        <SubmitCrewPaymentModal
          initialAllocationId={submitInitialAllocId}
          initialRecordType={submitInitialType}
          onClose={() => {
            setShowSubmitModal(false);
            setSubmitInitialAllocId(undefined);
            setSubmitInitialType(undefined);
          }}
        />
      )}

      {detailRecord && (
        <PaymentDetailModal
          record={detailRecord}
          onClose={() => setDetailRecordId(null)}
          onOpenSettle={() => {
            setSettleRecordId(detailRecord.id);
            setDetailRecordId(null);
          }}
        />
      )}

      {settleRecord && (
        <RecordSettlementModal
          record={settleRecord}
          onClose={() => setSettleRecordId(null)}
        />
      )}

      {selectedHistory && (
        <CrewMemberHistoryModal
          history={selectedHistory}
          onClose={() => setHistoryStaffId(null)}
        />
      )}
    </section>
  );
}
