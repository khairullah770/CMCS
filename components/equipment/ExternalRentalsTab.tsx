"use client";

import { ChangeEvent, FormEvent, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CreditCard,
  Download,
  Edit3,
  Eye,
  Mail,
  PackagePlus,
  Phone,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  Trash2,
  Truck,
  Upload,
  X,
} from "lucide-react";
import { useEquipmentWorkspace } from "../../lib/context/EquipmentContext";
import {
  calculateRentalFinancials,
  escapeCsvCell,
  formatCurrency,
  summarizeSupplierBalances,
} from "../../lib/equipment-logic";
import {
  EquipmentCondition,
  EquipmentSupplierProfile,
  ExternalRentalTransaction,
  RentalPaymentType,
  SecurityDepositStatus,
  SupplierEquipmentCatalogItem,
  SupplierType,
} from "../../lib/equipment-types";
import { Project } from "../../lib/types";

const CONDITIONS: EquipmentCondition[] = ["Excellent", "Good", "Fair", "Damaged"];
const PAYMENT_METHODS = ["Bank Transfer", "Cash", "Cheque", "Card", "Mobile Wallet"];

function paymentBadgeClass(status: ExternalRentalTransaction["paymentStatus"]) {
  if (status === "Paid") return "is-available";
  if (status === "Partially Paid") return "is-maintenance";
  return "is-lost";
}

function SupplierModal({
  supplier,
  onClose,
  onCreated,
}: {
  supplier?: EquipmentSupplierProfile;
  onClose: () => void;
  onCreated?: (supplier: EquipmentSupplierProfile) => void;
}) {
  const { saveSupplier } = useEquipmentWorkspace();
  const [name, setName] = useState(supplier?.name ?? "");
  const [supplierType, setSupplierType] = useState<SupplierType>(
    supplier?.supplierType ?? "Company",
  );
  const [contactPerson, setContactPerson] = useState(supplier?.contactPerson ?? "");
  const [phone, setPhone] = useState(supplier?.phone ?? "");
  const [email, setEmail] = useState(supplier?.email ?? "");
  const [country, setCountry] = useState(supplier?.country ?? "Afghanistan");
  const [city, setCity] = useState(supplier?.city ?? "Kabul");
  const [address, setAddress] = useState(supplier?.address ?? "");
  const [image, setImage] = useState(supplier?.image ?? "");
  const [notes, setNotes] = useState(supplier?.notes ?? "");
  const [status, setStatus] = useState<"Active" | "Inactive">(
    supplier?.status ?? "Active",
  );
  const [error, setError] = useState("");

  function handleImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Image size must be 5 MB or smaller.");
      return;
    }
    setError("");
    const reader = new FileReader();
    reader.onload = () => setImage(typeof reader.result === "string" ? reader.result : "");
    reader.readAsDataURL(file);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const res = saveSupplier({
      id: supplier?.id,
      code: supplier?.code,
      name: name.trim(),
      supplierType,
      contactPerson: contactPerson.trim(),
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
      city: city.trim(),
      country: country.trim(),
      image: image || undefined,
      taxId: supplier?.taxId ?? "",
      notes: notes.trim(),
      status,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    if (!supplier && res.data && onCreated) {
      onCreated(res.data);
    }
    onClose();
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog eqp-modal-wide" role="dialog" aria-modal="true">
        <div className="dialog-head">
          <div>
            <span className="eyebrow">
              {supplier ? supplier.code : "NEW RENTAL SUPPLIER"}
            </span>
            <h2>{supplier ? `Edit ${supplier.name}` : "Register External Supplier"}</h2>
            <p>
              Save vendor contact details first, then open their profile to add as many
              equipment items as needed.
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="dialog-form" onSubmit={submit}>
          <div className="eqp-form-grid">
            <label>
              <span>Supplier / Company Name *</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Pro Cinema Rentals"
              />
            </label>
            <label>
              <span>Supplier Type</span>
              <select
                value={supplierType}
                onChange={(e) => setSupplierType(e.target.value as SupplierType)}
              >
                <option value="Company">Rental Company</option>
                <option value="Individual">Individual Owner</option>
              </select>
            </label>
            <label>
              <span>Contact Person</span>
              <input
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                placeholder="Primary focal point"
              />
            </label>
            <label>
              <span>Phone Number</span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+93 7xx xxx xxx"
              />
            </label>
            <label>
              <span>Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="rentals@vendor.com"
              />
            </label>
            <label>
              <span>Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as "Active" | "Inactive")}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </label>
            <label>
              <span>Country</span>
              <input
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="e.g. Afghanistan"
              />
            </label>
            <label>
              <span>City</span>
              <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Kabul" />
            </label>
          </div>
          <label>
            <span>Address</span>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, district, building..."
            />
          </label>
          <label>
            <span>Notes</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <div className="eqp-upload-row">
            <label className="upload-field">
              <span>Supplier Image / Logo</span>
              <div>
                <Upload size={14} /> Upload Image
                <input type="file" accept="image/*" hidden onChange={handleImage} />
              </div>
            </label>
            {image && (
              <div className="eqp-img-preview">
                <img src={image} alt={name || "Supplier preview"} />
                <button type="button" onClick={() => setImage("")}>
                  Remove
                </button>
              </div>
            )}
          </div>
          {error && <p className="field-error">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-button">
              {supplier ? "Update Supplier" : "Save Supplier"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function SupplierCatalogItemModal({
  supplierId,
  item,
  onClose,
}: {
  supplierId: string;
  item?: SupplierEquipmentCatalogItem;
  onClose: () => void;
}) {
  const { saveSupplierCatalogItem } = useEquipmentWorkspace();
  const [name, setName] = useState(item?.name ?? "");
  const [brandModel, setBrandModel] = useState(item?.brandModel ?? "");
  const [availableQuantity, setAvailableQuantity] = useState(
    String(item?.availableQuantity ?? 1),
  );
  const [dailyRate, setDailyRate] = useState(String(item?.dailyRate ?? 0));
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [addedBanner, setAddedBanner] = useState("");
  const [error, setError] = useState("");

  function saveItem(keepOpen: boolean) {
    const res = saveSupplierCatalogItem({
      id: item?.id,
      supplierId,
      name: name.trim(),
      brandModel: brandModel.trim(),
      availableQuantity: Math.max(1, Number(availableQuantity) || 1),
      dailyRate: Math.max(0, Number(dailyRate) || 0),
      currency: "USD",
      notes: notes.trim(),
      isActive: true,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError("");
    if (keepOpen) {
      setAddedBanner(`Added "${name.trim()}". Enter the next equipment item below.`);
      setName("");
      setBrandModel("");
      setAvailableQuantity("1");
      setDailyRate("0");
      setNotes("");
    } else {
      onClose();
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    saveItem(false);
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog" role="dialog" aria-modal="true">
        <div className="dialog-head">
          <div>
            <span className="eyebrow">SUPPLIER EQUIPMENT ITEM</span>
            <h2>{item ? `Edit ${item.name}` : "Add Equipment to Supplier"}</h2>
            <p>
              Enter equipment name, brand/model, quantity, and daily rental price.
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="dialog-form" onSubmit={submit}>
          {addedBanner && <div className="eqp-alert-banner is-success">{addedBanner}</div>}
          <div className="eqp-form-grid">
            <label>
              <span>Equipment Name *</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. ARRI Alexa Mini LF"
              />
            </label>
            <label>
              <span>Brand / Model</span>
              <input
                value={brandModel}
                onChange={(e) => setBrandModel(e.target.value)}
                placeholder="e.g. ARRI Alexa Mini LF Kit"
              />
            </label>
            <label>
              <span>Supplier Quantity</span>
              <input
                type="number"
                min={1}
                value={availableQuantity}
                onChange={(e) => setAvailableQuantity(e.target.value)}
              />
            </label>
            <label>
              <span>Rental Price per Day (USD) *</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={dailyRate}
                onChange={(e) => setDailyRate(e.target.value)}
              />
            </label>
          </div>
          <label>
            <span>Specifications / Notes</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          {error && <p className="field-error">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Done / Close
            </button>
            {!item && (
              <button
                type="button"
                className="secondary-button"
                onClick={() => saveItem(true)}
              >
                <Plus size={14} /> Save & Add Another
              </button>
            )}
            <button type="submit" className="primary-button">
              Save Equipment Item
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CreateRentalModal({
  projects,
  initialSupplierId,
  initialCatalogItem,
  onClose,
}: {
  projects: Project[];
  initialSupplierId?: string;
  initialCatalogItem?: SupplierEquipmentCatalogItem;
  onClose: () => void;
}) {
  const { state, createExternalRental, canManageFinancePayments } = useEquipmentWorkspace();
  const today = new Date().toISOString().slice(0, 10);

  const [supplierId, setSupplierId] = useState(
    initialSupplierId ||
      initialCatalogItem?.supplierId ||
      state.suppliers[0]?.id ||
      "",
  );
  const supplierItems = state.supplierCatalog.filter((c) => c.supplierId === supplierId);

  const [catalogItemId, setCatalogItemId] = useState(initialCatalogItem?.id ?? "");
  const [equipmentName, setEquipmentName] = useState(initialCatalogItem?.name ?? "");
  const [brandModel, setBrandModel] = useState(initialCatalogItem?.brandModel ?? "");
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [quantity, setQuantity] = useState("1");
  const [dailyRate, setDailyRate] = useState(
    String(initialCatalogItem?.dailyRate ?? 250),
  );
  const [receivingDate, setReceivingDate] = useState(today);
  const [expectedReturnDate, setExpectedReturnDate] = useState(today);
  const [conditionOnReceive, setConditionOnReceive] =
    useState<EquipmentCondition>("Good");
  const [additionalCharges, setAdditionalCharges] = useState("0");
  const [additionalChargesNote, setAdditionalChargesNote] = useState("");
  const [securityDeposit, setSecurityDeposit] = useState("0");
  const [initialPaidAmount, setInitialPaidAmount] = useState("0");
  const [initialPaymentMethod, setInitialPaymentMethod] = useState("Bank Transfer");
  const [initialPaymentRef, setInitialPaymentRef] = useState("");
  const [alsoAllocateToProject, setAlsoAllocateToProject] = useState(true);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  function handleSelectCatalogItem(id: string) {
    setCatalogItemId(id);
    const found = state.supplierCatalog.find((c) => c.id === id);
    if (found) {
      setEquipmentName(found.name);
      setBrandModel(found.brandModel);
      setDailyRate(String(found.dailyRate));
    }
  }

  const preview = calculateRentalFinancials({
    quantity: Math.max(1, Number(quantity) || 1),
    dailyRate: Math.max(0, Number(dailyRate) || 0),
    receivingDate,
    expectedReturnDate,
    additionalCharges: Math.max(0, Number(additionalCharges) || 0),
    initialAmountPaid: canManageFinancePayments
      ? Math.max(0, Number(initialPaidAmount) || 0)
      : 0,
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const project = projects.find((p) => p.id === projectId);
    const res = createExternalRental({
      supplierId,
      catalogItemId: catalogItemId || undefined,
      projectId,
      projectName: project?.name ?? "CMCS Project",
      equipmentName,
      brandModel,
      quantity: Math.max(1, Number(quantity) || 1),
      dailyRate: Math.max(0, Number(dailyRate) || 0),
      receivingDate,
      expectedReturnDate,
      additionalCharges: Math.max(0, Number(additionalCharges) || 0),
      additionalChargesNote,
      securityDeposit: Math.max(0, Number(securityDeposit) || 0),
      initialPaidAmount: canManageFinancePayments
        ? Math.max(0, Number(initialPaidAmount) || 0)
        : 0,
      initialPaymentMethod,
      initialPaymentRef,
      conditionOnReceive,
      notes,
      alsoAllocateToProject,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onClose();
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog eqp-modal-wide" role="dialog" aria-modal="true">
        <div className="dialog-head">
          <div>
            <span className="eyebrow">NEW EXTERNAL RENTAL TRANSACTION</span>
            <h2>Rent Equipment for Project</h2>
            <p>
              Each rental creates an immutable transaction snapshot preserving exact daily rates,
              dates, condition, and separate refundable deposit.
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="dialog-form" onSubmit={submit}>
          <div className="eqp-form-grid">
            <label>
              <span>Registered Supplier *</span>
              <select
                value={supplierId}
                onChange={(e) => {
                  setSupplierId(e.target.value);
                  setCatalogItemId("");
                }}
              >
                {state.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Select Supplier Item (Optional)</span>
              <select
                value={catalogItemId}
                onChange={(e) => handleSelectCatalogItem(e.target.value)}
              >
                <option value="">— Custom / One-off item —</option>
                {supplierItems.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {formatCurrency(c.dailyRate)}/day
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Equipment Name *</span>
              <input
                value={equipmentName}
                onChange={(e) => setEquipmentName(e.target.value)}
                placeholder="Equipment name"
              />
            </label>

            <label>
              <span>Brand / Model</span>
              <input value={brandModel} onChange={(e) => setBrandModel(e.target.value)} />
            </label>

            <label>
              <span>CMCS Project *</span>
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Quantity *</span>
              <input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>

            <label>
              <span>Daily Rental Rate (USD / unit / day) *</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={dailyRate}
                onChange={(e) => setDailyRate(e.target.value)}
              />
            </label>

            <label>
              <span>Receiving Date *</span>
              <input
                type="date"
                value={receivingDate}
                onChange={(e) => setReceivingDate(e.target.value)}
              />
            </label>

            <label>
              <span>Expected Return Date *</span>
              <input
                type="date"
                value={expectedReturnDate}
                onChange={(e) => setExpectedReturnDate(e.target.value)}
              />
            </label>

            <label>
              <span>Condition on Receive</span>
              <select
                value={conditionOnReceive}
                onChange={(e) => setConditionOnReceive(e.target.value as EquipmentCondition)}
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Refundable Security Deposit (Separate)</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={securityDeposit}
                onChange={(e) => setSecurityDeposit(e.target.value)}
              />
            </label>

            <label>
              <span>Additional Charges (Transport/Overtime)</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={additionalCharges}
                onChange={(e) => setAdditionalCharges(e.target.value)}
              />
            </label>

            <label>
              <span>Additional Charges Note</span>
              <input
                value={additionalChargesNote}
                onChange={(e) => setAdditionalChargesNote(e.target.value)}
                placeholder="Reason for extra charges"
              />
            </label>
          </div>

          {canManageFinancePayments && (
            <div className="eqp-subpanel">
              <div className="eqp-subpanel-head">
                <CreditCard size={15} />
                <strong>Optional Initial Payment (Finance)</strong>
              </div>
              <div className="eqp-form-grid">
                <label>
                  <span>Initial Payment Amount (USD)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={initialPaidAmount}
                    onChange={(e) => setInitialPaidAmount(e.target.value)}
                  />
                </label>
                <label>
                  <span>Payment Method</span>
                  <select
                    value={initialPaymentMethod}
                    onChange={(e) => setInitialPaymentMethod(e.target.value)}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Reference / Receipt #</span>
                  <input
                    value={initialPaymentRef}
                    onChange={(e) => setInitialPaymentRef(e.target.value)}
                    placeholder="TXN-..."
                  />
                </label>
              </div>
            </div>
          )}

          <div className="eqp-calc-summary">
            <div>
              <small>Duration</small>
              <strong>{preview.durationDays} day(s)</strong>
            </div>
            <div>
              <small>Base Rental ({quantity} × ${dailyRate} × {preview.durationDays}d)</small>
              <strong>{formatCurrency(preview.baseRentalCost)}</strong>
            </div>
            <div>
              <small>Total Project Rental Expense</small>
              <strong>{formatCurrency(preview.totalRentalExpense)}</strong>
            </div>
            <div>
              <small>Refundable Deposit (Excluded from Expense)</small>
              <strong>{formatCurrency(Number(securityDeposit || 0))}</strong>
            </div>
          </div>

          <label className="eqp-checkbox-inline">
            <input
              type="checkbox"
              checked={alsoAllocateToProject}
              onChange={(e) => setAlsoAllocateToProject(e.target.checked)}
            />
            <span>Automatically log this external equipment under Project Bookings</span>
          </label>

          <label>
            <span>Rental Agreement Notes</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>

          {error && <p className="field-error">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-button">
              Create Rental Transaction
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function RentalDetailAndPaymentsModal({
  rentalId,
  onClose,
}: {
  rentalId: string;
  onClose: () => void;
}) {
  const {
    state,
    canManageOperations,
    canManageFinancePayments,
    updateRentalReturnAndCondition,
    recordRentalPayment,
    updateSecurityDepositStatus,
  } = useEquipmentWorkspace();

  const rental = state.externalRentals.find((r) => r.id === rentalId);
  const [actualReturnDate, setActualReturnDate] = useState(
    rental?.actualReturnDate ?? "",
  );
  const [expectedReturnDate, setExpectedReturnDate] = useState(
    rental?.expectedReturnDate ?? "",
  );
  const [conditionOnReturn, setConditionOnReturn] = useState<EquipmentCondition>(
    rental?.conditionOnReturn ?? "Good",
  );
  const [additionalCharges, setAdditionalCharges] = useState(
    String(rental?.additionalCharges ?? 0),
  );
  const [additionalChargesNote, setAdditionalChargesNote] = useState(
    rental?.additionalChargesNote ?? "",
  );
  const [returnNotes, setReturnNotes] = useState(rental?.notes ?? "");

  // Payment form state
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payAmount, setPayAmount] = useState("");
  const [payType, setPayType] = useState<RentalPaymentType>("Rental Payment");
  const [payMethod, setPayMethod] = useState("Bank Transfer");
  const [payRef, setPayRef] = useState("");
  const [payReceiptName, setPayReceiptName] = useState("");
  const [payReceiptData, setPayReceiptData] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  if (!rental) return null;

  function handleReceiptFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPayReceiptName(file.name);
    const reader = new FileReader();
    reader.onload = () =>
      setPayReceiptData(typeof reader.result === "string" ? reader.result : "");
    reader.readAsDataURL(file);
  }

  function handleSaveReturn(e: FormEvent) {
    e.preventDefault();
    if (!rental) return;
    const res = updateRentalReturnAndCondition({
      rentalId: rental.id,
      actualReturnDate: actualReturnDate || undefined,
      expectedReturnDate,
      conditionOnReturn: actualReturnDate ? conditionOnReturn : rental.conditionOnReturn,
      additionalCharges: Math.max(0, Number(additionalCharges) || 0),
      additionalChargesNote,
      notes: returnNotes,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError("");
    setFeedback("Return dates, condition, and charges updated.");
  }

  function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    if (!rental) return;
    const res = recordRentalPayment({
      rentalId: rental.id,
      paymentDate: payDate,
      amount: Number(payAmount),
      paymentType: payType,
      paymentMethod: payMethod,
      referenceNumber: payRef,
      receiptName: payReceiptName || undefined,
      receiptData: payReceiptData || undefined,
      notes: payNotes,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setPayAmount("");
    setPayRef("");
    setPayReceiptName("");
    setPayReceiptData("");
    setPayNotes("");
    setError("");
    setFeedback("Payment recorded in ledger.");
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog eqp-modal-wide" role="dialog" aria-modal="true">
        <div className="dialog-head">
          <div>
            <span className="eyebrow">
              {rental.code} · {rental.supplierName}
            </span>
            <h2>{rental.equipmentName}</h2>
            <p>
              Project: <strong>{rental.projectName}</strong> · {rental.quantity} unit(s) @{" "}
              {formatCurrency(rental.dailyRate)}/day × {rental.durationDays} days
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="eqp-detail-body">
          <div className="eqp-detail-metrics">
            <div>
              <small>Total Rental Expense</small>
              <strong>{formatCurrency(rental.totalRentalExpense)}</strong>
            </div>
            <div>
              <small>Amount Paid</small>
              <strong className="eqp-text-green">{formatCurrency(rental.amountPaid)}</strong>
            </div>
            <div>
              <small>Remaining Balance</small>
              <strong className={rental.remainingBalance > 0 ? "eqp-text-amber" : "eqp-text-green"}>
                {formatCurrency(rental.remainingBalance)}
              </strong>
            </div>
            <div>
              <small>Payment Status</small>
              <span className={`eqp-status-badge ${paymentBadgeClass(rental.paymentStatus)}`}>
                {rental.paymentStatus}
              </span>
            </div>
          </div>

          <div className="eqp-deposit-banner">
            <div>
              <ShieldCheck size={16} />
              <div>
                <strong>
                  Refundable Security Deposit: {formatCurrency(rental.securityDeposit)} (
                  {rental.securityDepositStatus})
                </strong>
                <small>
                  Tracked separately from CMCS rental expenses and Finance expense reports.
                </small>
              </div>
            </div>
            {canManageFinancePayments && rental.securityDeposit > 0 && rental.securityDepositStatus === "Held" && (
              <div className="eqp-deposit-actions">
                <button
                  type="button"
                  className="secondary-button eqp-compact-btn"
                  onClick={() => updateSecurityDepositStatus(rental.id, "Refunded")}
                >
                  Mark Refunded
                </button>
                <button
                  type="button"
                  className="secondary-button eqp-compact-btn"
                  onClick={() =>
                    updateSecurityDepositStatus(rental.id, "Applied to Balance")
                  }
                >
                  Apply to Balance
                </button>
              </div>
            )}
          </div>

          {error && <p className="field-error">{error}</p>}
          {feedback && <div className="eqp-alert-banner is-success">{feedback}</div>}

          <div className="eqp-history-split">
            {(canManageOperations || canManageFinancePayments) && (
              <form className="eqp-subpanel" onSubmit={handleSaveReturn}>
                <div className="eqp-subpanel-head">
                  <Truck size={15} />
                  <strong>Return Dates, Condition & Extra Charges</strong>
                </div>
                <div className="eqp-form-grid">
                  <label>
                    <span>Expected Return</span>
                    <input
                      type="date"
                      value={expectedReturnDate}
                      onChange={(e) => setExpectedReturnDate(e.target.value)}
                    />
                  </label>
                  <label>
                    <span>Actual Return Date</span>
                    <input
                      type="date"
                      value={actualReturnDate}
                      onChange={(e) => setActualReturnDate(e.target.value)}
                    />
                  </label>
                  <label>
                    <span>Condition on Receive</span>
                    <input value={rental.conditionOnReceive} disabled />
                  </label>
                  <label>
                    <span>Condition on Return</span>
                    <select
                      value={conditionOnReturn}
                      onChange={(e) => setConditionOnReturn(e.target.value as EquipmentCondition)}
                    >
                      {CONDITIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Additional Charges (USD)</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={additionalCharges}
                      onChange={(e) => setAdditionalCharges(e.target.value)}
                    />
                  </label>
                  <label>
                    <span>Extra Charge Reason</span>
                    <input
                      value={additionalChargesNote}
                      onChange={(e) => setAdditionalChargesNote(e.target.value)}
                    />
                  </label>
                </div>
                <label>
                  <span>Notes</span>
                  <input value={returnNotes} onChange={(e) => setReturnNotes(e.target.value)} />
                </label>
                <div className="eqp-inline-end">
                  <button type="submit" className="secondary-button">
                    Save Return / Charges
                  </button>
                </div>
              </form>
            )}

            <div className="eqp-subpanel">
              <div className="eqp-subpanel-head">
                <Receipt size={15} />
                <strong>Payment Ledger ({rental.payments.length})</strong>
              </div>
              {canManageFinancePayments && (
                <form className="eqp-payment-form" onSubmit={handleRecordPayment}>
                  <div className="eqp-form-grid">
                    <label>
                      <span>Payment Date</span>
                      <input
                        type="date"
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Amount (USD) *</span>
                      <input
                        type="number"
                        min={0.01}
                        step="0.01"
                        placeholder={String(rental.remainingBalance || 0)}
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Payment Type</span>
                      <select
                        value={payType}
                        onChange={(e) => setPayType(e.target.value as RentalPaymentType)}
                      >
                        <option value="Rental Payment">Rental Payment</option>
                        <option value="Additional Charge">Additional Charge Payment</option>
                        <option value="Security Deposit">Security Deposit</option>
                        <option value="Deposit Refund">Deposit Refund</option>
                      </select>
                    </label>
                    <label>
                      <span>Method</span>
                      <select
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value)}
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Reference #</span>
                      <input
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                        placeholder="TXN / Voucher #"
                      />
                    </label>
                    <label className="upload-field">
                      <span>Receipt Attachment</span>
                      <div>
                        <Upload size={13} /> {payReceiptName || "Attach receipt"}
                        <input type="file" hidden onChange={handleReceiptFile} />
                      </div>
                    </label>
                  </div>
                  <div className="eqp-inline-end">
                    <button type="submit" className="primary-button eqp-compact-btn">
                      <Plus size={14} /> Add Payment
                    </button>
                  </div>
                </form>
              )}

              <div className="eqp-payment-list">
                {rental.payments.length === 0 ? (
                  <p className="eqp-muted-text">No payments logged yet.</p>
                ) : (
                  rental.payments.map((p) => (
                    <div className="eqp-mini-row" key={p.id}>
                      <div>
                        <strong>
                          {formatCurrency(p.amount)} · {p.paymentType}
                        </strong>
                        <small>
                          {p.paymentDate} · {p.paymentMethod}
                          {p.referenceNumber ? ` · Ref ${p.referenceNumber}` : ""}
                          {p.receiptName ? ` · Receipt: ${p.receiptName}` : ""}
                        </small>
                      </div>
                      <small>{p.recordedBy}</small>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ExternalRentalsTab({ projects }: { projects: Project[] }) {
  const {
    state,
    canManageOperations,
    canManageFinancePayments,
    deleteSupplier,
    deleteSupplierCatalogItem,
    removeExternalRental,
  } = useEquipmentWorkspace();

  const [subView, setSubView] = useState<"suppliers" | "transactions">("suppliers");
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("All");
  const [supplierModal, setSupplierModal] = useState<EquipmentSupplierProfile | "new" | null>(
    null,
  );
  const [catalogModal, setCatalogModal] = useState<{
    supplierId: string;
    item?: SupplierEquipmentCatalogItem;
  } | null>(null);
  const [newRentalContext, setNewRentalContext] = useState<{
    supplierId?: string;
    catalogItem?: SupplierEquipmentCatalogItem;
  } | null>(null);
  const [detailRentalId, setDetailRentalId] = useState<string | null>(null);
  const [confirmDeleteSupplierId, setConfirmDeleteSupplierId] = useState<string | null>(null);
  const [confirmRemoveRentalId, setConfirmRemoveRentalId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

  function handleDeleteSupplier(id: string) {
    const res = deleteSupplier(id);
    if (!res.ok) {
      setActionError(res.error);
    } else {
      setActionError("");
      if (selectedSupplierId === id) {
        setSelectedSupplierId(null);
      }
    }
    setConfirmDeleteSupplierId(null);
  }

  function handleRemoveRental(rentalId: string) {
    const res = removeExternalRental(rentalId);
    if (!res.ok) {
      setActionError(res.error);
    } else {
      setActionError("");
      if (detailRentalId === rentalId) {
        setDetailRentalId(null);
      }
    }
    setConfirmRemoveRentalId(null);
  }

  const selectedSupplier = state.suppliers.find((s) => s.id === selectedSupplierId);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.suppliers.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        (s.country ?? "").toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q),
    );
  }, [search, state.suppliers]);

  const filteredRentals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.externalRentals.filter((r) => {
      const matchSearch =
        !q ||
        r.code.toLowerCase().includes(q) ||
        r.equipmentName.toLowerCase().includes(q) ||
        r.supplierName.toLowerCase().includes(q) ||
        r.projectName.toLowerCase().includes(q);
      const matchPay = paymentFilter === "All" || r.paymentStatus === paymentFilter;
      return matchSearch && matchPay;
    });
  }, [paymentFilter, search, state.externalRentals]);

  function exportRentalsCsv() {
    const headers = [
      "Rental Code",
      "Supplier",
      "Project",
      "Equipment",
      "Qty",
      "Daily Rate",
      "Receiving Date",
      "Expected Return",
      "Actual Return",
      "Days",
      "Base Cost",
      "Additional Charges",
      "Total Expense",
      "Paid",
      "Balance",
      "Status",
      "Security Deposit",
      "Deposit Status",
    ];
    const rows = filteredRentals.map((r) => [
      r.code,
      r.supplierName,
      r.projectName,
      r.equipmentName,
      r.quantity,
      r.dailyRate,
      r.receivingDate,
      r.expectedReturnDate,
      r.actualReturnDate ?? "",
      r.durationDays,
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
    a.download = `cmcs-external-rentals-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Supplier Profile Detail Screen
  if (selectedSupplier) {
    const summary = summarizeSupplierBalances(state.externalRentals, selectedSupplier.id);
    const catalog = state.supplierCatalog.filter(
      (c) => c.supplierId === selectedSupplier.id,
    );
    const supplierRentals = state.externalRentals.filter(
      (r) => r.supplierId === selectedSupplier.id,
    );

    return (
      <div className="eqp-tab-stack">
        {actionError && (
          <div className="eqp-alert-banner is-error">
            <AlertTriangle size={16} />
            <span>{actionError}</span>
            <button type="button" onClick={() => setActionError("")} aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
        )}
        <div className="panel eqp-supplier-hero">
          <div className="eqp-supplier-hero-top">
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setSelectedSupplierId(null);
                setConfirmDeleteSupplierId(null);
              }}
            >
              <ArrowLeft size={15} /> All Suppliers
            </button>
            <div className="eqp-actions">
              {canManageOperations && (
                confirmDeleteSupplierId === selectedSupplier.id ? (
                  <div className="eqp-confirm-inline">
                    <button
                      type="button"
                      className="eqp-danger-btn"
                      onClick={() => handleDeleteSupplier(selectedSupplier.id)}
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      className="eqp-cancel-mini"
                      onClick={() => setConfirmDeleteSupplierId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => setSupplierModal(selectedSupplier)}
                    >
                      <Edit3 size={14} /> Edit Profile
                    </button>
                    <button
                      type="button"
                      className="icon-button danger-text"
                      onClick={() => setConfirmDeleteSupplierId(selectedSupplier.id)}
                      aria-label={`Delete ${selectedSupplier.name}`}
                      title="Delete supplier"
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                )
              )}
            </div>
          </div>

          <div className="eqp-supplier-title-block">
            {selectedSupplier.image && (
              <div className="eqp-supplier-avatar">
                <img src={selectedSupplier.image} alt={selectedSupplier.name} />
              </div>
            )}
            <div>
              <span className="eyebrow">
                {selectedSupplier.code} · {selectedSupplier.supplierType}
              </span>
              <h2>{selectedSupplier.name}</h2>
              <div className="eqp-supplier-contact-row">
                <span>
                  <Building2 size={13} /> {selectedSupplier.contactPerson || "Primary Contact"}
                </span>
                {selectedSupplier.phone && (
                  <span>
                    <Phone size={13} /> {selectedSupplier.phone}
                  </span>
                )}
                {selectedSupplier.email && (
                  <span>
                    <Mail size={13} /> {selectedSupplier.email}
                  </span>
                )}
                <span>
                  {[selectedSupplier.address, selectedSupplier.city, selectedSupplier.country]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </div>
            </div>
          </div>

          <div className="eqp-detail-metrics">
            <div>
              <small>Catalog Items</small>
              <strong>{catalog.length}</strong>
            </div>
            <div>
              <small>Rental Expense Total</small>
              <strong>{formatCurrency(summary.totalExpense)}</strong>
            </div>
            <div>
              <small>Amount Paid</small>
              <strong className="eqp-text-green">{formatCurrency(summary.totalPaid)}</strong>
            </div>
            <div>
              <small>Outstanding Balance</small>
              <strong className={summary.outstandingBalance > 0 ? "eqp-text-amber" : "eqp-text-green"}>
                {formatCurrency(summary.outstandingBalance)}
              </strong>
            </div>
            <div>
              <small>Refundable Deposits Held</small>
              <strong>{formatCurrency(summary.heldDeposits)}</strong>
            </div>
          </div>
        </div>

        <section className="panel eqp-table-panel">
          <div className="eqp-panel-header">
            <div>
              <h3>Supplier Equipment Items ({catalog.length})</h3>
              <p>Registered equipment items available from {selectedSupplier.name}</p>
            </div>
            {canManageOperations && (
              <button
                type="button"
                className="primary-button eqp-compact-btn"
                onClick={() => setCatalogModal({ supplierId: selectedSupplier.id })}
              >
                <PackagePlus size={14} /> Add Equipment Item
              </button>
            )}
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Equipment Name</th>
                  <th>Brand / Model</th>
                  <th>Available Qty</th>
                  <th>Daily Price</th>
                  <th>Notes</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {catalog.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.name}</strong>
                    </td>
                    <td>{item.brandModel || "—"}</td>
                    <td>{item.availableQuantity}</td>
                    <td>
                      <strong>{formatCurrency(item.dailyRate)}/day</strong>
                    </td>
                    <td>{item.notes || "—"}</td>
                    <td>
                      <div className="eqp-actions">
                        {canManageOperations && (
                          <>
                            <button
                              type="button"
                              className="secondary-button eqp-compact-btn"
                              onClick={() =>
                                setNewRentalContext({
                                  supplierId: selectedSupplier.id,
                                  catalogItem: item,
                                })
                              }
                            >
                              Rent for Project
                            </button>
                            <button
                              type="button"
                              className="icon-button"
                              onClick={() =>
                                setCatalogModal({ supplierId: selectedSupplier.id, item })
                              }
                            >
                              <Edit3 size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-button danger-text"
                              onClick={() => deleteSupplierCatalogItem(item.id)}
                            >
                              <X size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {catalog.length === 0 && (
              <div className="eqp-empty-mini">
                No catalog items registered for this supplier yet.
              </div>
            )}
          </div>
        </section>

        <section className="panel eqp-table-panel">
          <div className="eqp-panel-header">
            <div>
              <h3>Immutable Rental Transaction History ({supplierRentals.length})</h3>
              <p>Every transaction preserves its agreed daily rate, dates, return condition, and payments</p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Equipment</th>
                  <th>Project</th>
                  <th>Dates (Rec → Ret)</th>
                  <th>Rate × Qty × Days</th>
                  <th>Total Expense</th>
                  <th>Paid / Balance</th>
                  <th>Deposit (Separate)</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {supplierRentals.map((r) => (
                  <tr key={r.id}>
                    <td className="eqp-code-mono">{r.code}</td>
                    <td>
                      <strong>{r.equipmentName}</strong>
                    </td>
                    <td>{r.projectName}</td>
                    <td>
                      <div className="eqp-cell-stack">
                        <span>{r.receivingDate} → {r.actualReturnDate || r.expectedReturnDate}</span>
                        <small>{r.actualReturnDate ? `Returned (${r.conditionOnReturn || "Checked"})` : "Active / Expected"}</small>
                      </div>
                    </td>
                    <td>
                      {formatCurrency(r.dailyRate)} × {r.quantity} × {r.durationDays}d
                    </td>
                    <td>
                      <strong>{formatCurrency(r.totalRentalExpense)}</strong>
                    </td>
                    <td>
                      <div className="eqp-cell-stack">
                        <span className="eqp-text-green">{formatCurrency(r.amountPaid)} paid</span>
                        <small>{formatCurrency(r.remainingBalance)} bal</small>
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
                      {confirmRemoveRentalId === r.id ? (
                        <div className="eqp-confirm-inline">
                          <button
                            type="button"
                            className="eqp-danger-btn"
                            onClick={() => handleRemoveRental(r.id)}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            className="eqp-cancel-mini"
                            onClick={() => setConfirmRemoveRentalId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="eqp-actions">
                          <button
                            type="button"
                            className="secondary-button eqp-compact-btn"
                            onClick={() => setDetailRentalId(r.id)}
                          >
                            <Eye size={13} /> Manage
                          </button>
                          {(canManageOperations || canManageFinancePayments) && (
                            <button
                              type="button"
                              className="icon-button danger-text"
                              onClick={() => setConfirmRemoveRentalId(r.id)}
                              aria-label={`Remove rental ${r.code}`}
                              title="Cancel / Remove rental"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {supplierModal && (
          <SupplierModal
            supplier={supplierModal === "new" ? undefined : supplierModal}
            onClose={() => setSupplierModal(null)}
          />
        )}
        {catalogModal && (
          <SupplierCatalogItemModal
            supplierId={catalogModal.supplierId}
            item={catalogModal.item}
            onClose={() => setCatalogModal(null)}
          />
        )}
        {newRentalContext && (
          <CreateRentalModal
            projects={projects}
            initialSupplierId={newRentalContext.supplierId}
            initialCatalogItem={newRentalContext.catalogItem}
            onClose={() => setNewRentalContext(null)}
          />
        )}
        {detailRentalId && (
          <RentalDetailAndPaymentsModal
            rentalId={detailRentalId}
            onClose={() => setDetailRentalId(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="eqp-tab-stack">
      <div className="eqp-toolbar panel">
        <div className="eqp-subview-pills">
          <button
            type="button"
            className={subView === "suppliers" ? "selected" : ""}
            onClick={() => setSubView("suppliers")}
          >
            Suppliers Directory ({state.suppliers.length})
          </button>
          <button
            type="button"
            className={subView === "transactions" ? "selected" : ""}
            onClick={() => setSubView("transactions")}
          >
            Rental Transactions ({state.externalRentals.length})
          </button>
        </div>

        <div className="eqp-search-box">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              subView === "suppliers"
                ? "Search suppliers, contact person, city, country..."
                : "Search rentals, equipment, supplier, project..."
            }
          />
        </div>

        <div className="eqp-toolbar-controls">
          {subView === "transactions" && (
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
            >
              <option value="All">All payment statuses</option>
              <option value="Unpaid">Unpaid</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Paid">Paid</option>
            </select>
          )}
          <button type="button" className="secondary-button" onClick={exportRentalsCsv}>
            <Download size={14} /> Export Rentals
          </button>
          {(canManageOperations || canManageFinancePayments) && (
            <>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setSupplierModal("new")}
              >
                <Building2 size={14} /> Register Supplier
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => setNewRentalContext({})}
              >
                <Plus size={14} /> New Rental
              </button>
            </>
          )}
        </div>
      </div>

      {actionError && (
        <div className="eqp-alert-banner is-error">
          <AlertTriangle size={16} />
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError("")} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}

      {subView === "suppliers" ? (
        <div className="eqp-cards-grid">
          {filteredSuppliers.map((sup) => {
            const summary = summarizeSupplierBalances(state.externalRentals, sup.id);
            const itemCount = state.supplierCatalog.filter(
              (c) => c.supplierId === sup.id,
            ).length;
            return (
              <div className="panel eqp-supplier-card" key={sup.id}>
                <div className="eqp-supplier-card-head">
                  <div className="eqp-supplier-card-main">
                    {sup.image && (
                      <img
                        src={sup.image}
                        alt={sup.name}
                        className="eqp-supplier-card-logo"
                      />
                    )}
                    <div>
                      <span className="eqp-code-mono">
                        {sup.code} · {sup.supplierType}
                      </span>
                      <h3>{sup.name}</h3>
                      <small>
                        {sup.contactPerson || "Contact on file"} ·{" "}
                        {sup.phone || [sup.city, sup.country].filter(Boolean).join(", ")}
                      </small>
                    </div>
                  </div>
                  <span
                    className={`eqp-status-badge ${
                      sup.status === "Active" ? "is-available" : "is-lost"
                    }`}
                  >
                    {sup.status}
                  </span>
                </div>

                <div className="eqp-supplier-card-stats">
                  <div>
                    <small>Catalog Items</small>
                    <strong>{itemCount}</strong>
                  </div>
                  <div>
                    <small>Rentals</small>
                    <strong>{summary.rentalCount}</strong>
                  </div>
                  <div>
                    <small>Outstanding</small>
                    <strong className={summary.outstandingBalance > 0 ? "eqp-text-amber" : "eqp-text-green"}>
                      {formatCurrency(summary.outstandingBalance)}
                    </strong>
                  </div>
                  <div>
                    <small>Deposits Held</small>
                    <strong>{formatCurrency(summary.heldDeposits)}</strong>
                  </div>
                </div>

                <div className="eqp-supplier-card-actions">
                  {confirmDeleteSupplierId === sup.id ? (
                    <div className="eqp-confirm-inline">
                      <button
                        type="button"
                        className="eqp-danger-btn"
                        onClick={() => handleDeleteSupplier(sup.id)}
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="eqp-cancel-mini"
                        onClick={() => setConfirmDeleteSupplierId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="primary-button eqp-compact-btn"
                        onClick={() => setSelectedSupplierId(sup.id)}
                      >
                        Open Supplier Profile
                      </button>
                      {canManageOperations && (
                        <>
                          <button
                            type="button"
                            className="secondary-button eqp-compact-btn"
                            onClick={() => setSupplierModal(sup)}
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                          <button
                            type="button"
                            className="icon-button danger-text"
                            onClick={() => setConfirmDeleteSupplierId(sup.id)}
                            aria-label={`Delete ${sup.name}`}
                            title="Delete supplier"
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="panel eqp-table-panel">
          <div className="eqp-panel-header">
            <div>
              <h3>External Rental Transactions</h3>
              <p>
                Per-day rental pricing with project linkage & separate refundable security
                deposits
              </p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Equipment & Supplier</th>
                  <th>Project</th>
                  <th>Dates & Condition</th>
                  <th>Pricing Formula</th>
                  <th>Total Expense</th>
                  <th>Paid / Balance</th>
                  <th>Deposit</th>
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
                          In: {r.conditionOnReceive}
                          {r.conditionOnReturn ? ` · Out: ${r.conditionOnReturn}` : ""}
                        </small>
                      </div>
                    </td>
                    <td>
                      {r.quantity} × {formatCurrency(r.dailyRate)} × {r.durationDays}d
                    </td>
                    <td>
                      <strong>{formatCurrency(r.totalRentalExpense)}</strong>
                    </td>
                    <td>
                      <div className="eqp-cell-stack">
                        <span className="eqp-text-green">{formatCurrency(r.amountPaid)} paid</span>
                        <small>{formatCurrency(r.remainingBalance)} due</small>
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
                      {confirmRemoveRentalId === r.id ? (
                        <div className="eqp-confirm-inline">
                          <button
                            type="button"
                            className="eqp-danger-btn"
                            onClick={() => handleRemoveRental(r.id)}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            className="eqp-cancel-mini"
                            onClick={() => setConfirmRemoveRentalId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="eqp-actions">
                          <button
                            type="button"
                            className="secondary-button eqp-compact-btn"
                            onClick={() => setDetailRentalId(r.id)}
                          >
                            <Eye size={13} /> Details & Pay
                          </button>
                          {(canManageOperations || canManageFinancePayments) && (
                            <button
                              type="button"
                              className="icon-button danger-text"
                              onClick={() => setConfirmRemoveRentalId(r.id)}
                              aria-label={`Remove rental ${r.code}`}
                              title="Cancel / Remove rental"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {supplierModal && (
        <SupplierModal
          supplier={supplierModal === "new" ? undefined : supplierModal}
          onClose={() => setSupplierModal(null)}
          onCreated={(created) => setSelectedSupplierId(created.id)}
        />
      )}
      {newRentalContext && (
        <CreateRentalModal
          projects={projects}
          initialSupplierId={newRentalContext.supplierId}
          initialCatalogItem={newRentalContext.catalogItem}
          onClose={() => setNewRentalContext(null)}
        />
      )}
      {detailRentalId && (
        <RentalDetailAndPaymentsModal
          rentalId={detailRentalId}
          onClose={() => setDetailRentalId(null)}
        />
      )}
    </div>
  );
}
