"use client";

import { ChangeEvent, FormEvent, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileCheck2,
  FileText,
  History,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  TrendingUp,
  Upload,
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
  computeRemainingBillableForAllocation,
  escapeCrewCsvCell,
  formatCrewMoney,
  isAllocationEligibleForFinance,
} from "../../lib/crew-logic";

function SubmitCrewPaymentModal({
  onClose,
}: {
  onClose: () => void;
}) {
  const { allocations, payments, submitPaymentRecord } = useCrewWorkspace();

  const eligibleAllocations = useMemo(
    () =>
      allocations
        .filter((a) => isAllocationEligibleForFinance(a))
        .map((a) => ({
          allocation: a,
          allowance: computeRemainingBillableForAllocation(a, payments),
        }))
        .filter((entry) => entry.allowance.remainingBillable > 0.005),
    [allocations, payments],
  );

  const [allocationId, setAllocationId] = useState<string>(
    eligibleAllocations[0]?.allocation.id ?? "",
  );
  const [recordType, setRecordType] = useState<CrewPaymentRecordType>("External Invoice");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [documentDate, setDocumentDate] = useState(new Date().toISOString().slice(0, 10));
  const [requestedAmount, setRequestedAmount] = useState<number>(
    eligibleAllocations[0]?.allowance.remainingBillable ?? 0,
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
      setError("Select an eligible completed crew allocation first.");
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
            <span className="eyebrow">FINANCE / FREELANCER & CREW PAYABLES</span>
            <h2>Submit Invoice or Issue Payment Voucher</h2>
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
              <strong>Verification & Overbilling Controls</strong>
              <p>
                Only completed project allocations with remaining billable fees are eligible. Submissions enter Pending Verification and are never auto-approved.
              </p>
            </div>
          </div>

          {eligibleAllocations.length === 0 ? (
            <div className="empty-state">
              <FileCheck2 size={26} />
              <h3>No unbilled completed allocations</h3>
              <p>
                Mark a crew allocation as Completed inside Production → Projects → Crew Allocation to make it eligible for invoicing or payment voucher issuance.
              </p>
            </div>
          ) : (
            <>
              <label>
                Completed Project Crew Allocation *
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
                      · Already Billed:{" "}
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
                  Document Type *
                  <select
                    value={recordType}
                    onChange={(e) => setRecordType(e.target.value as CrewPaymentRecordType)}
                  >
                    <option value="External Invoice">External Invoice (Crew / Vendor)</option>
                    <option value="Payment Voucher">Internal Payment Voucher (No Invoice)</option>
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
                    Voucher Reference
                    <input disabled value="Auto-generated (CVOU-xxxx)" />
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
                  <span className="crew-field-label">Supporting Invoice / Voucher Scan</span>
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
                  Notes / Deliverable Confirmation
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Deliverable sign-off notes, banking instructions..."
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
            <h2>Record Payment · {record.recordCode}</h2>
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
              <small>Linked Allocation & Project</small>
              <strong>
                {record.allocationCode} · {record.projectId}
              </strong>
              <span>{record.responsibility}</span>
            </div>
            <div>
              <small>Document & Date</small>
              <strong>
                {record.recordType === "External Invoice"
                  ? `Invoice #${record.invoiceNumber}`
                  : `Voucher ${record.recordCode}`}
              </strong>
              <span>Issued {record.documentDate}</span>
            </div>
            <div>
              <small>Verification & Approval</small>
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
                <History size={13} /> Payment & Settlement History ({record.transactions.length})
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
    canSubmitCrewPayments,
    canVerifyCrewPayments,
    canApproveCrewPayments,
    canRecordSettlements,
    processPaymentAction,
  } = useCrewWorkspace();

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"All" | CrewPaymentRecordType>("All");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [staffFilter, setStaffFilter] = useState<string>("All");
  const [projectFilter, setProjectFilter] = useState<string>("All");
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [detailRecordId, setDetailRecordId] = useState<string | null>(null);
  const [settleRecordId, setSettleRecordId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (typeFilter !== "All" && p.recordType !== typeFilter) return false;
      if (staffFilter !== "All" && p.staffId !== staffFilter) return false;
      if (projectFilter !== "All" && p.projectId !== projectFilter) return false;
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
        if (statusFilter === "Rejected" && p.approvalStatus !== "Rejected" && p.verificationStatus !== "Rejected") {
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
  }, [payments, projectFilter, search, staffFilter, statusFilter, typeFilter]);

  const totals = useMemo(() => {
    const sumCurrency = (currency: CrewCurrency) => {
      const approvedList = payments.filter(
        (p) => p.currency === currency && p.approvalStatus === "Approved",
      );
      const approved = approvedList.reduce((s, p) => s + p.approvedAmount, 0);
      const paid = approvedList.reduce((s, p) => s + p.paidAmount, 0);
      const outstanding = approvedList.reduce((s, p) => s + p.outstandingAmount, 0);
      return { approved, paid, outstanding };
    };
    const afn = sumCurrency("AFN");
    const usd = sumCurrency("USD");
    const pendingReview = payments.filter(
      (p) =>
        p.verificationStatus === "Pending Verification" ||
        (p.verificationStatus === "Verified" && p.approvalStatus === "Pending Approval"),
    ).length;
    const eligibleToBill = allocations.filter(
      (a) =>
        isAllocationEligibleForFinance(a) &&
        computeRemainingBillableForAllocation(a, payments).remainingBillable > 0.005,
    ).length;
    return { afn, usd, pendingReview, eligibleToBill };
  }, [allocations, payments]);

  const detailRecord = useMemo(
    () => payments.find((p) => p.id === detailRecordId) ?? null,
    [detailRecordId, payments],
  );
  const settleRecord = useMemo(
    () => payments.find((p) => p.id === settleRecordId) ?? null,
    [payments, settleRecordId],
  );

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
      p.invoiceNumber || "Internal Voucher",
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
        eyebrow="FINANCE / FREELANCER & CREW PAYMENTS"
        title="Freelancer & External Crew Payments"
        copy="Dedicated payable ledger for external crew invoices and internal payment vouchers — separate from internal payroll and client billing."
        action={canSubmitCrewPayments ? "Submit Invoice / Voucher" : undefined}
        onAction={() => setShowSubmitModal(true)}
      />

      <div className="eqp-kpi-grid">
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Approved Crew Payables</span>
            <span className="eqp-kpi-icon eqp-icon-blue">
              <FileText size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{formatCrewMoney(totals.afn.approved, "AFN")}</div>
          <div className="eqp-kpi-sub">
            {totals.usd.approved > 0
              ? `+ ${formatCrewMoney(totals.usd.approved, "USD")} USD approved`
              : "Verified & executive-approved payables"}
          </div>
        </div>
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Total Settled to Crew</span>
            <span className="eqp-kpi-icon eqp-icon-green">
              <TrendingUp size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{formatCrewMoney(totals.afn.paid, "AFN")}</div>
          <div className="eqp-kpi-sub">
            {totals.usd.paid > 0
              ? `+ ${formatCrewMoney(totals.usd.paid, "USD")} USD paid`
              : "Cumulative partial & full settlements"}
          </div>
        </div>
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Outstanding Crew Balance</span>
            <span className="eqp-kpi-icon eqp-icon-amber">
              <CreditCard size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{formatCrewMoney(totals.afn.outstanding, "AFN")}</div>
          <div className="eqp-kpi-sub">
            {totals.usd.outstanding > 0
              ? `+ ${formatCrewMoney(totals.usd.outstanding, "USD")} USD remaining`
              : "Approved balance awaiting settlement"}
          </div>
        </div>
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Verification & Approval Queue</span>
            <span className="eqp-kpi-icon eqp-icon-slate">
              <ShieldCheck size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{totals.pendingReview}</div>
          <div className="eqp-kpi-sub">
            {totals.eligibleToBill} completed allocations eligible to bill
          </div>
        </div>
      </div>

      <div className="crew-toolbar crew-finance-toolbar panel">
        <label className="inline-search">
          <Search size={14} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search record, invoice #, crew name or project..."
          />
        </label>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as "All" | CrewPaymentRecordType)}
          aria-label="Filter by document type"
        >
          <option value="All">All Document Types</option>
          <option value="External Invoice">External Invoices</option>
          <option value="Payment Voucher">Internal Payment Vouchers</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by payment status"
        >
          <option value="All">All Statuses</option>
          <option value="Pending Verification">Pending Verification</option>
          <option value="Awaiting Approval">Verified (Awaiting Approval)</option>
          <option value="Unpaid">Approved · Unpaid</option>
          <option value="Partially Paid">Approved · Partially Paid</option>
          <option value="Paid">Paid (Settled)</option>
          <option value="Rejected">Rejected</option>
        </select>
        <select
          value={staffFilter}
          onChange={(e) => setStaffFilter(e.target.value)}
          aria-label="Filter by staff"
        >
          <option value="All">All Crew & Freelancers</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.staffCode} · {s.fullName}
            </option>
          ))}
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
        <button type="button" className="button button-secondary" onClick={exportCsv}>
          <Download size={14} /> Export CSV
        </button>
      </div>

      <div className="panel">
        {filtered.length > 0 ? (
          <div className="crew-history-table-wrap">
            <table className="crew-history-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Staff Member</th>
                  <th>Project & Allocation</th>
                  <th>Verification</th>
                  <th>Approval</th>
                  <th>Agreed / Approved</th>
                  <th>Paid / Outstanding</th>
                  <th>Status</th>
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
                          {rec.staffCode} · {rec.staffType}
                        </small>
                        <small>{rec.staffDesignation}</small>
                      </td>
                      <td>
                        <strong>{rec.projectName}</strong>
                        <small className="mono-cell">
                          {rec.allocationCode} · {rec.projectId}
                        </small>
                      </td>
                      <td>
                        <span
                          className={`crew-pill is-${rec.verificationStatus.toLowerCase().replace(/\s+/g, "-")}`}
                        >
                          {rec.verificationStatus}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`crew-pill is-${rec.approvalStatus.toLowerCase().replace(/\s+/g, "-")}`}
                        >
                          {rec.approvalStatus}
                        </span>
                      </td>
                      <td className="mono-cell">
                        <strong>{formatCrewMoney(rec.requestedAmount, rec.currency)}</strong>
                        <small>
                          {rec.approvalStatus === "Approved"
                            ? `Approved: ${formatCrewMoney(rec.approvedAmount, rec.currency)}`
                            : `Fee Cap: ${formatCrewMoney(rec.allocationTotalFee, rec.currency)}`}
                        </small>
                      </td>
                      <td className="mono-cell">
                        <strong>Paid: {formatCrewMoney(rec.paidAmount, rec.currency)}</strong>
                        <small>
                          Due: {formatCrewMoney(rec.outstandingAmount, rec.currency)}
                        </small>
                        {rec.approvalStatus === "Approved" && (
                          <div className="crew-progress-track">
                            <span style={{ width: `${pct}%` }} />
                          </div>
                        )}
                      </td>
                      <td>
                        <span
                          className={`crew-pill is-${rec.paymentStatus.toLowerCase().replace(/\s+/g, "-")}`}
                        >
                          {rec.paymentStatus}
                        </span>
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
              Submit an external invoice or issue an internal payment voucher for a completed project crew allocation.
            </p>
          </div>
        )}
      </div>

      {showSubmitModal && <SubmitCrewPaymentModal onClose={() => setShowSubmitModal(false)} />}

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
    </section>
  );
}
