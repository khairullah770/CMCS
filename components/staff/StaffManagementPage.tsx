"use client";

import { ChangeEvent, FormEvent, useMemo, useState } from "react";
import {
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Edit3,
  ExternalLink,
  FileText,
  FolderKanban,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  Upload,
  UserCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { PageHeader } from "../common/PageHeader";
import { SaveCrewStaffPayload, useCrewWorkspace } from "../../lib/context/CrewContext";
import {
  CrewAvailability,
  CrewPortfolioDocument,
  CrewRecordStatus,
  CrewStaffMember,
  CrewStaffType,
} from "../../lib/crew-types";
import { formatCrewMoney } from "../../lib/crew-logic";

type CrewFormState = {
  prefix: string;
  fullName: string;
  photoUrl: string;
  staffType: CrewStaffType;
  designation: string;
  mobile: string;
  telephone: string;
  email: string;
  city: string;
  country: string;
  address: string;
  experience: string;
  professionalBio: string;
  skillsText: string;
  supplierName: string;
  companyName: string;
  managedBy: string;
  portfolioDocuments: CrewPortfolioDocument[];
  availabilityStatus: CrewAvailability;
  recordStatus: CrewRecordStatus;
};

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formFromStaff(member?: CrewStaffMember): CrewFormState {
  return {
    prefix: member?.prefix ?? "Mr.",
    fullName: member?.fullName ?? "",
    photoUrl: member?.photoUrl ?? "",
    staffType: member?.staffType ?? "Freelancer",
    designation: member?.designation ?? "",
    mobile: member?.mobile ?? "",
    telephone: member?.telephone ?? "",
    email: member?.email ?? "",
    city: member?.city ?? "",
    country: member?.country ?? "Afghanistan",
    address: member?.address ?? "",
    experience: member?.experience ?? "",
    professionalBio: member?.professionalBio ?? "",
    skillsText: member?.skills.join(", ") ?? "",
    supplierName: member?.supplierName ?? "",
    companyName: member?.companyName ?? "",
    managedBy: member?.managedBy ?? "Wali Khan (Head of Operations)",
    portfolioDocuments: member?.portfolioDocuments ?? [],
    availabilityStatus: member?.availabilityStatus ?? "Available",
    recordStatus: member?.recordStatus ?? "Active",
  };
}

function StaffAvatar({
  member,
  large = false,
}: {
  member: Pick<CrewStaffMember, "fullName" | "photoUrl" | "staffType">;
  large?: boolean;
}) {
  return (
    <span
      className={`crew-avatar ${large ? "large" : ""} ${
        member.staffType === "External Crew" ? "is-external" : "is-freelancer"
      }`}
    >
      {member.photoUrl ? (
        <img src={member.photoUrl} alt={member.fullName} />
      ) : (
        initialsFromName(member.fullName)
      )}
    </span>
  );
}

function StaffFormModal({
  member,
  onClose,
  onSubmit,
}: {
  member?: CrewStaffMember;
  onClose: () => void;
  onSubmit: (payload: SaveCrewStaffPayload) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [form, setForm] = useState<CrewFormState>(() => formFromStaff(member));
  const [newDocTitle, setNewDocTitle] = useState("");
  const [newDocType, setNewDocType] = useState<CrewPortfolioDocument["docType"]>("Portfolio Link");
  const [newDocUrl, setNewDocUrl] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const update = <K extends keyof CrewFormState>(key: K, value: CrewFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handlePhotoUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("Photograph must be smaller than 2 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        update("photoUrl", reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePortfolioFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError("Uploaded document must be smaller than 3 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const doc: CrewPortfolioDocument = {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: newDocTitle.trim() || file.name,
        docType: newDocType === "Portfolio Link" ? "CV / Resume" : newDocType,
        url: reader.result,
        fileName: file.name,
        uploadedAt: new Date().toISOString().slice(0, 10),
      };
      update("portfolioDocuments", [...form.portfolioDocuments, doc]);
      setNewDocTitle("");
    };
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const addPortfolioLink = () => {
    if (!newDocTitle.trim() || !newDocUrl.trim()) {
      setError("Provide both document title and URL before adding a link.");
      return;
    }
    setError("");
    const doc: CrewPortfolioDocument = {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: newDocTitle.trim(),
      docType: newDocType,
      url: newDocUrl.trim(),
      uploadedAt: new Date().toISOString().slice(0, 10),
    };
    update("portfolioDocuments", [...form.portfolioDocuments, doc]);
    setNewDocTitle("");
    setNewDocUrl("");
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!form.fullName.trim() || !form.designation.trim()) {
      setError("Full Name and Professional Designation are required.");
      return;
    }
    setSaving(true);
    const result = await onSubmit({
      id: member?.id,
      prefix: form.prefix,
      fullName: form.fullName.trim(),
      photoUrl: form.photoUrl,
      staffType: form.staffType,
      designation: form.designation.trim(),
      mobile: form.mobile.trim(),
      telephone: form.telephone.trim(),
      email: form.email.trim(),
      city: form.city.trim(),
      country: form.country.trim() || "Afghanistan",
      address: form.address.trim(),
      experience: form.experience.trim(),
      professionalBio: form.professionalBio.trim(),
      skills: form.skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      supplierName: form.supplierName.trim(),
      companyName: form.companyName.trim(),
      managedBy: form.managedBy.trim() || "Head of Operations",
      portfolioDocuments: form.portfolioDocuments,
      availabilityStatus: form.availabilityStatus,
      recordStatus: form.recordStatus,
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.error || "Unable to save staff profile.");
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
        aria-labelledby="staff-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="crew-modal-title-group">
            <span className="eyebrow">
              {member ? `EDIT PROFILE · ${member.staffCode}` : "NEW FREELANCER / EXTERNAL CREW"}
            </span>
            <h2 id="staff-modal-title">
              {member ? `Edit ${member.fullName}` : "Add Staff Profile"}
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

            <div className="staff-upload-row">
              <StaffAvatar
                member={{
                  fullName: form.fullName || "New Staff",
                  photoUrl: form.photoUrl,
                  staffType: form.staffType,
                }}
                large
              />
              <div className="crew-upload-meta">
                <strong>
                  {member ? `Staff ID: ${member.staffCode}` : "Staff ID: Auto-generated upon save"}
                </strong>
                <p>
                  Unified Freelancer &amp; External Crew directory profile. Rates are negotiated
                  separately per project.
                </p>
                <div className="crew-upload-actions">
                  <label className="button button-secondary staff-upload-button">
                    <Upload size={14} />
                    <span>{form.photoUrl ? "Change Photograph" : "Upload Photograph"}</span>
                    <input type="file" accept="image/*" hidden onChange={handlePhotoUpload} />
                  </label>
                  {form.photoUrl && (
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => update("photoUrl", "")}
                    >
                      Remove Photo
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="crew-form-section">
              <div className="crew-form-section-head">
                <h3>Identity &amp; Classification</h3>
                <span>Core directory record and engagement type</span>
              </div>
              <div className="staff-form-grid three">
                <label>
                  <span>Prefix</span>
                  <select value={form.prefix} onChange={(e) => update("prefix", e.target.value)}>
                    <option>Mr.</option>
                    <option>Ms.</option>
                    <option>Mrs.</option>
                    <option>Dr.</option>
                  </select>
                </label>
                <label className="crew-col-span-2">
                  <span>Full Name *</span>
                  <input
                    required
                    value={form.fullName}
                    onChange={(e) => update("fullName", e.target.value)}
                    placeholder="e.g. Farid Ahmadi"
                  />
                </label>
                <label>
                  <span>Staff Type *</span>
                  <select
                    value={form.staffType}
                    onChange={(e) => update("staffType", e.target.value as CrewStaffType)}
                  >
                    <option value="Freelancer">Freelancer</option>
                    <option value="External Crew">External Crew</option>
                  </select>
                </label>
                <label className="crew-col-span-2">
                  <span>Professional Designation *</span>
                  <input
                    required
                    value={form.designation}
                    onChange={(e) => update("designation", e.target.value)}
                    placeholder="e.g. Cameraman, Sound Recordist, Video Editor"
                  />
                </label>
                <label>
                  <span>Availability</span>
                  <select
                    value={form.availabilityStatus}
                    onChange={(e) =>
                      update("availabilityStatus", e.target.value as CrewAvailability)
                    }
                  >
                    <option value="Available">Available</option>
                    <option value="Unavailable">Unavailable</option>
                  </select>
                </label>
                <label>
                  <span>Profile Status</span>
                  <select
                    value={form.recordStatus}
                    onChange={(e) => update("recordStatus", e.target.value as CrewRecordStatus)}
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="crew-form-section">
              <div className="crew-form-section-head">
                <h3>Contact &amp; Location</h3>
                <span>Direct communication channels and base city</span>
              </div>
              <div className="staff-form-grid two">
                <label>
                  <span>Mobile</span>
                  <input
                    value={form.mobile}
                    onChange={(e) => update("mobile", e.target.value)}
                    placeholder="+93 70 000 0000"
                  />
                </label>
                <label>
                  <span>Telephone</span>
                  <input
                    value={form.telephone}
                    onChange={(e) => update("telephone", e.target.value)}
                    placeholder="+93 20 000 0000"
                  />
                </label>
                <label>
                  <span>Email</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => update("email", e.target.value)}
                    placeholder="name@domain.com"
                  />
                </label>
                <label>
                  <span>City</span>
                  <input
                    value={form.city}
                    onChange={(e) => update("city", e.target.value)}
                    placeholder="Kabul"
                  />
                </label>
                <label>
                  <span>Country</span>
                  <input
                    value={form.country}
                    onChange={(e) => update("country", e.target.value)}
                    placeholder="Afghanistan"
                  />
                </label>
                <label>
                  <span>Street / Address</span>
                  <input
                    value={form.address}
                    onChange={(e) => update("address", e.target.value)}
                    placeholder="District, street..."
                  />
                </label>
              </div>
            </div>

            <div className="crew-form-section">
              <div className="crew-form-section-head">
                <h3>Skills, Agency &amp; Experience</h3>
                <span>Specialties, management line, and production background</span>
              </div>
              <div className="staff-form-grid two">
                <label>
                  <span>Skills / Specialties (comma-separated)</span>
                  <input
                    value={form.skillsText}
                    onChange={(e) => update("skillsText", e.target.value)}
                    placeholder="Documentary Camera, Sony FX6, Live OB"
                  />
                </label>
                <label>
                  <span>Company / Crew Agency (if applicable)</span>
                  <input
                    value={form.companyName}
                    onChange={(e) => update("companyName", e.target.value)}
                    placeholder="Self-Employed or Crew Agency"
                  />
                </label>
                <label>
                  <span>Supplier / Crew Pool</span>
                  <input
                    value={form.supplierName}
                    onChange={(e) => update("supplierName", e.target.value)}
                    placeholder="Optional external supplier reference"
                  />
                </label>
                <label>
                  <span>Managed By</span>
                  <input
                    value={form.managedBy}
                    onChange={(e) => update("managedBy", e.target.value)}
                    placeholder="Head of Operations"
                  />
                </label>
              </div>

              <div className="staff-form-grid two">
                <label>
                  <span>Experience Summary</span>
                  <textarea
                    rows={3}
                    value={form.experience}
                    onChange={(e) => update("experience", e.target.value)}
                    placeholder="Years of experience, camera/audio workflows, regional shoots..."
                  />
                </label>
                <label>
                  <span>Professional Details &amp; Notes</span>
                  <textarea
                    rows={3}
                    value={form.professionalBio}
                    onChange={(e) => update("professionalBio", e.target.value)}
                    placeholder="Equipment familiarity, languages, certifications, field notes..."
                  />
                </label>
              </div>
            </div>

            <div className="crew-portfolio-editor">
              <div className="crew-detail-heading">
                <strong>Portfolio &amp; Documents ({form.portfolioDocuments.length})</strong>
                <span>Attach showreels, CVs, ID copies, or contracts</span>
              </div>
              <div className="crew-portfolio-add-row">
                <input
                  value={newDocTitle}
                  onChange={(e) => setNewDocTitle(e.target.value)}
                  placeholder="Document / Portfolio title (e.g. 2026 Showreel or CV)"
                />
                <select
                  value={newDocType}
                  onChange={(e) =>
                    setNewDocType(e.target.value as CrewPortfolioDocument["docType"])
                  }
                >
                  <option value="Portfolio Link">Portfolio Link</option>
                  <option value="CV / Resume">CV / Resume</option>
                  <option value="ID / Passport">ID / Passport</option>
                  <option value="Contract">Contract</option>
                  <option value="Certificate">Certificate</option>
                  <option value="Other">Other</option>
                </select>
                <input
                  value={newDocUrl}
                  onChange={(e) => setNewDocUrl(e.target.value)}
                  placeholder="https://... or upload file"
                />
                <div className="crew-portfolio-btn-group">
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={addPortfolioLink}
                  >
                    <Plus size={14} /> Add Link
                  </button>
                  <label className="button button-secondary staff-upload-button">
                    <Upload size={14} />
                    <span>Upload File</span>
                    <input type="file" hidden onChange={handlePortfolioFileUpload} />
                  </label>
                </div>
              </div>
              {form.portfolioDocuments.length > 0 && (
                <div className="crew-portfolio-chips">
                  {form.portfolioDocuments.map((doc) => (
                    <div key={doc.id} className="crew-portfolio-chip">
                      <FileText size={14} />
                      <span>
                        <strong>{doc.title}</strong>
                        <small>{doc.docType}</small>
                      </span>
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() =>
                          update(
                            "portfolioDocuments",
                            form.portfolioDocuments.filter((d) => d.id !== doc.id),
                          )
                        }
                        aria-label="Remove document"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="modal-actions">
            <button type="button" className="button button-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button button-primary" disabled={saving}>
              {saving ? "Saving..." : member ? "Save Changes" : "Save Staff Profile"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function StaffManagementPage({ embedded = false }: { embedded?: boolean }) {
  const {
    staff,
    allocations,
    payments,
    canManageStaff,
    saveStaff,
    deleteStaff,
    getStaffFinancialSummary,
  } = useCrewWorkspace();

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<CrewStaffType | "All">("All");
  const [availabilityFilter, setAvailabilityFilter] = useState<CrewAvailability | "All">("All");
  const [statusFilter, setStatusFilter] = useState<CrewRecordStatus | "All">("All");
  const [selectedId, setSelectedId] = useState<string>(staff[0]?.id ?? "");
  const [dialog, setDialog] = useState<CrewStaffMember | "new" | null>(null);
  const [notice, setNotice] = useState<string>("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return staff.filter((member) => {
      const matchQuery =
        !q ||
        `${member.staffCode} ${member.fullName} ${member.designation} ${member.skills.join(" ")} ${member.city} ${member.supplierName}`
          .toLowerCase()
          .includes(q);
      const matchType = typeFilter === "All" || member.staffType === typeFilter;
      const matchAvail =
        availabilityFilter === "All" || member.availabilityStatus === availabilityFilter;
      const matchStatus = statusFilter === "All" || member.recordStatus === statusFilter;
      return matchQuery && matchType && matchAvail && matchStatus;
    });
  }, [availabilityFilter, query, staff, statusFilter, typeFilter]);

  const selected = useMemo(
    () =>
      filtered.find((item) => item.id === selectedId) ??
      staff.find((item) => item.id === selectedId) ??
      filtered[0] ??
      null,
    [filtered, selectedId, staff],
  );

  const selectedSummary = useMemo(
    () => (selected ? getStaffFinancialSummary(selected.id) : null),
    [getStaffFinancialSummary, selected],
  );

  const selectedAllocations = useMemo(
    () =>
      selected
        ? allocations.filter((a) => a.staffId === selected.id)
        : [],
    [allocations, selected],
  );

  const selectedPayments = useMemo(
    () => (selected ? payments.filter((p) => p.staffId === selected.id) : []),
    [payments, selected],
  );

  const stats = useMemo(() => {
    const freelancers = staff.filter((s) => s.staffType === "Freelancer").length;
    const externalCrew = staff.filter((s) => s.staffType === "External Crew").length;
    const availableNow = staff.filter(
      (s) => s.recordStatus === "Active" && s.availabilityStatus === "Available",
    ).length;
    const activeAssignments = allocations.filter(
      (a) => a.allocationStatus === "Assigned" || a.allocationStatus === "In Progress",
    ).length;
    return { freelancers, externalCrew, availableNow, activeAssignments };
  }, [allocations, staff]);

  const handleDelete = async (member: CrewStaffMember) => {
    const res = await deleteStaff(member.id);
    if (!res.ok) {
      setNotice(res.error);
      return;
    }
    setNotice(`Deleted ${member.fullName} (${member.staffCode}).`);
  };

  return (
    <section className="page-section crew-page">
      {embedded ? (
        <div className="resource-subview-bar">
          <div>
            <h2>Freelancers & External Crew</h2>
            <p>
              Unified external crew directory with free-text designations, portfolio records, live project history, and Finance-calculated balances.
            </p>
          </div>
          {canManageStaff && (
            <button
              type="button"
              className="button button-primary"
              onClick={() => setDialog("new")}
            >
              <Plus size={16} /> Add Freelancer / Crew
            </button>
          )}
        </div>
      ) : (
        <PageHeader
          eyebrow="RESOURCES / STAFF"
          title="Freelancers & External Crew"
          copy="Unified external crew directory with free-text designations, portfolio records, live project history, and Finance-calculated balances."
          action={canManageStaff ? "Add Freelancer / Crew" : undefined}
          onAction={() => setDialog("new")}
        />
      )}

      <div className="eqp-kpi-grid">
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Unified Staff Roster</span>
            <span className="eqp-kpi-icon eqp-icon-blue">
              <Users size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{staff.length}</div>
          <div className="eqp-kpi-sub">
            {stats.freelancers} Freelancers · {stats.externalCrew} External Crew
          </div>
        </div>
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Available & Active</span>
            <span className="eqp-kpi-icon eqp-icon-green">
              <CheckCircle2 size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{stats.availableNow}</div>
          <div className="eqp-kpi-sub">Ready for project crew allocation</div>
        </div>
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">Active Project Assignments</span>
            <span className="eqp-kpi-icon eqp-icon-blue">
              <FolderKanban size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{stats.activeAssignments}</div>
          <div className="eqp-kpi-sub">Currently deployed across CMCS projects</div>
        </div>
        <div className="panel eqp-kpi-card">
          <div className="eqp-kpi-head">
            <span className="eqp-kpi-label">External Crew Pool</span>
            <span className="eqp-kpi-icon eqp-icon-slate">
              <Briefcase size={15} />
            </span>
          </div>
          <div className="eqp-kpi-value">{stats.externalCrew}</div>
          <div className="eqp-kpi-sub">Contracted broadcast & field specialists</div>
        </div>
      </div>

      <div className="crew-toolbar panel">
        <label className="inline-search">
          <Search size={14} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Staff ID, name, designation, city or skill..."
          />
        </label>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as CrewStaffType | "All")}
          aria-label="Filter by staff type"
        >
          <option value="All">All Staff Types</option>
          <option value="Freelancer">Freelancer</option>
          <option value="External Crew">External Crew</option>
        </select>
        <select
          value={availabilityFilter}
          onChange={(e) => setAvailabilityFilter(e.target.value as CrewAvailability | "All")}
          aria-label="Filter by availability"
        >
          <option value="All">All Availability</option>
          <option value="Available">Available</option>
          <option value="Unavailable">Unavailable</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as CrewRecordStatus | "All")}
          aria-label="Filter by status"
        >
          <option value="All">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      {notice && (
        <div className="crew-inline-notice">
          <span>{notice}</span>
          <button type="button" className="icon-button" onClick={() => setNotice("")} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="crew-layout">
        <div className="panel crew-directory">
          <div className="crew-directory-heading">
            <div>
              <h2>Staff Directory</h2>
              <p>
                Showing {filtered.length} of {staff.length} profiles
              </p>
            </div>
            <span>{typeFilter === "All" ? "Unified Roster" : typeFilter}</span>
          </div>
          <div className="crew-directory-list">
            {filtered.map((member) => (
              <button
                type="button"
                key={member.id}
                className={selected?.id === member.id ? "selected" : ""}
                onClick={() => setSelectedId(member.id)}
              >
                <StaffAvatar member={member} />
                <span>
                  <strong>
                    {member.prefix} {member.fullName}
                  </strong>
                  <small>{member.designation}</small>
                  <em>
                    {member.staffCode} · {member.staffType}
                    {member.city ? ` · ${member.city}` : ""}
                  </em>
                </span>
                <b
                  className={
                    member.recordStatus !== "Active"
                      ? "crew-inactive"
                      : member.availabilityStatus === "Available"
                        ? "crew-available"
                        : "crew-unavailable"
                  }
                >
                  {member.recordStatus !== "Active" ? "Inactive" : member.availabilityStatus}
                </b>
              </button>
            ))}
            {filtered.length === 0 && (
              <div className="empty-state">
                <Search size={24} />
                <p>No matching Freelancers or External Crew profiles.</p>
              </div>
            )}
          </div>
        </div>

        {selected ? (
          <div className="panel crew-profile">
            <div className="crew-profile-header">
              <div className="staff-profile-identity">
                <StaffAvatar member={selected} large />
                <div>
                  <span className="eyebrow">
                    {selected.staffCode} · {selected.staffType}
                  </span>
                  <h2>
                    {selected.prefix} {selected.fullName}
                  </h2>
                  <p>{selected.designation}</p>
                  <div className="staff-tags">
                    <span className={selected.staffType === "External Crew" ? "tag-crew" : "tag-free"}>
                      {selected.staffType}
                    </span>
                    {selected.skills.map((skill) => (
                      <span key={skill}>{skill}</span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="staff-profile-actions">
                <span
                  className={`crew-status ${
                    selected.availabilityStatus === "Available" ? "active" : "inactive"
                  }`}
                >
                  {selected.availabilityStatus}
                </span>
                <span
                  className={`crew-status ${
                    selected.recordStatus === "Active" ? "active" : "inactive"
                  }`}
                >
                  {selected.recordStatus}
                </span>
                {canManageStaff && (
                  <>
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => setDialog(selected)}
                    >
                      <Edit3 size={14} /> Edit
                    </button>
                    <button
                      type="button"
                      className="icon-button danger-text"
                      onClick={() => handleDelete(selected)}
                      aria-label="Delete staff"
                      title="Delete unused profile"
                    >
                      <Trash2 size={16} />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="crew-profile-body">
              <section className="crew-detail-section">
                <div className="crew-detail-heading">
                  <strong>
                    <CreditCard size={13} /> Financial Summary (Calculated from Finance Transactions)
                  </strong>
                  <span>
                    {selectedSummary?.totalAllocations ?? 0} Assignments ·{" "}
                    {selectedSummary?.paymentRecordsCount ?? 0} Invoices / Vouchers
                  </span>
                </div>
                {selectedSummary && selectedSummary.totalsByCurrency.length > 0 ? (
                  <div className="crew-finance-summary-grid">
                    {selectedSummary.totalsByCurrency.map((row) => (
                      <div key={row.currency} className="crew-finance-currency-card">
                        <div className="crew-finance-currency-title">{row.currency} Ledger</div>
                        <div className="crew-finance-metrics">
                          <div>
                            <small>Agreed Project Fees</small>
                            <strong>{formatCrewMoney(row.agreedFeeTotal, row.currency)}</strong>
                          </div>
                          <div>
                            <small>Approved Payables</small>
                            <strong>{formatCrewMoney(row.approvedTotal, row.currency)}</strong>
                          </div>
                          <div>
                            <small>Paid to Date</small>
                            <strong className="is-paid">
                              {formatCrewMoney(row.paidTotal, row.currency)}
                            </strong>
                          </div>
                          <div>
                            <small>Outstanding Balance</small>
                            <strong className={row.outstandingTotal > 0 ? "is-due" : ""}>
                              {formatCrewMoney(row.outstandingTotal, row.currency)}
                            </strong>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="crew-muted-note">
                    No project allocations or Finance payment transactions recorded yet. Project-specific fees are set per project allocation.
                  </p>
                )}
              </section>

              <section className="crew-detail-section">
                <div className="crew-detail-heading">
                  <strong>Professional Details & Experience</strong>
                </div>
                <div className="crew-detail-grid">
                  <div>
                    <small>Professional Designation</small>
                    <strong>{selected.designation}</strong>
                  </div>
                  <div>
                    <small>Staff Type</small>
                    <strong>{selected.staffType}</strong>
                  </div>
                  <div>
                    <small>Company / Agency</small>
                    <strong>{selected.companyName || "Independent"}</strong>
                  </div>
                  <div>
                    <small>Supplier / Crew Pool</small>
                    <strong>{selected.supplierName || "Direct Engagement"}</strong>
                  </div>
                  <div>
                    <small>Managed By</small>
                    <strong>{selected.managedBy}</strong>
                  </div>
                  <div>
                    <small>Profile Created</small>
                    <strong>{selected.createdAt}</strong>
                  </div>
                </div>
                {selected.experience && (
                  <div className="crew-text-block">
                    <small>Experience</small>
                    <p>{selected.experience}</p>
                  </div>
                )}
                {selected.professionalBio && (
                  <div className="crew-text-block">
                    <small>Professional Notes</small>
                    <p>{selected.professionalBio}</p>
                  </div>
                )}
              </section>

              <section className="crew-detail-section">
                <div className="crew-detail-heading">
                  <strong>Contact & Location</strong>
                </div>
                <div className="crew-detail-grid">
                  <div>
                    <small>
                      <Phone size={11} /> Mobile
                    </small>
                    <strong>{selected.mobile || "Not provided"}</strong>
                  </div>
                  <div>
                    <small>
                      <Phone size={11} /> Telephone
                    </small>
                    <strong>{selected.telephone || "Not provided"}</strong>
                  </div>
                  <div>
                    <small>
                      <Mail size={11} /> Email
                    </small>
                    <strong>{selected.email || "Not provided"}</strong>
                  </div>
                  <div>
                    <small>
                      <MapPin size={11} /> Location
                    </small>
                    <strong>
                      {[selected.city, selected.country].filter(Boolean).join(", ") || "Not provided"}
                    </strong>
                  </div>
                </div>
                {selected.address && (
                  <div className="crew-text-block">
                    <small>Address</small>
                    <p>{selected.address}</p>
                  </div>
                )}
              </section>

              <section className="crew-detail-section">
                <div className="crew-detail-heading">
                  <strong>Portfolio & Documents ({selected.portfolioDocuments.length})</strong>
                </div>
                {selected.portfolioDocuments.length > 0 ? (
                  <div className="crew-docs-list">
                    {selected.portfolioDocuments.map((doc) => {
                      const isHttp = /^https?:\/\//i.test(doc.url);
                      const isData = doc.url.startsWith("data:");
                      return (
                        <div key={doc.id} className="crew-doc-row">
                          <div>
                            <FileText size={15} />
                            <div>
                              <strong>{doc.title}</strong>
                              <small>
                                {doc.docType} · Uploaded {doc.uploadedAt}
                              </small>
                            </div>
                          </div>
                          {(isHttp || isData) ? (
                            <a
                              href={doc.url}
                              target={isHttp ? "_blank" : undefined}
                              rel={isHttp ? "noopener noreferrer" : undefined}
                              download={isData ? doc.fileName || doc.title : undefined}
                              className="button button-secondary crew-doc-link"
                            >
                              <ExternalLink size={13} /> {isHttp ? "Open" : "Download"}
                            </a>
                          ) : (
                            <span className="crew-doc-ref">{doc.fileName || doc.url}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="crew-muted-note">No portfolio links or documents uploaded yet.</p>
                )}
              </section>

              <section className="crew-detail-section">
                <div className="crew-detail-heading">
                  <strong>
                    <CalendarDays size={13} /> Project History & Crew Allocations ({selectedAllocations.length})
                  </strong>
                </div>
                {selectedAllocations.length > 0 ? (
                  <div className="crew-history-cards">
                    {selectedAllocations.map((alloc) => {
                      const linkedPay = selectedPayments.filter(
                        (p) =>
                          p.allocationId === alloc.id &&
                          p.approvalStatus !== "Rejected" &&
                          p.verificationStatus !== "Rejected",
                      );
                      const paidSummary =
                        linkedPay.length === 0
                          ? "Not Billed"
                          : linkedPay.every((p) => p.paymentStatus === "Paid")
                            ? "Paid"
                            : linkedPay.some((p) => p.paidAmount > 0)
                              ? "Partially Paid"
                              : linkedPay.some((p) => p.approvalStatus === "Approved")
                                ? "Approved (Unpaid)"
                                : "In Review";
                      const paidSlug = paidSummary.toLowerCase().replace(/[^a-z0-9]+/g, "-");
                      return (
                        <article key={alloc.id} className="crew-history-card">
                          <div className="crew-history-card-top">
                            <div className="crew-history-card-title">
                              <div className="crew-history-card-code-row">
                                <span className="crew-history-code">{alloc.allocationCode}</span>
                                <span className="crew-history-project-id">{alloc.projectId}</span>
                              </div>
                              <strong>{alloc.projectName}</strong>
                              <p>{alloc.responsibility}</p>
                            </div>
                            <div className="crew-history-card-badges">
                              <span
                                className={`crew-pill is-${alloc.allocationStatus.toLowerCase().replace(/\s+/g, "-")}`}
                              >
                                {alloc.allocationStatus}
                              </span>
                              <span className={`crew-pill crew-finance-pill is-fin-${paidSlug}`}>
                                Finance: {paidSummary}
                              </span>
                            </div>
                          </div>
                          <div className="crew-history-card-meta">
                            <div>
                              <small>Dates</small>
                              <strong className="mono-cell">
                                {alloc.startDate} → {alloc.endDate}
                              </strong>
                            </div>
                            <div>
                              <small>Model &amp; Rate</small>
                              <strong>
                                {alloc.paymentModel} · {alloc.units} ×{" "}
                                {formatCrewMoney(alloc.agreedRate, alloc.currency)}
                              </strong>
                            </div>
                            <div>
                              <small>Agreed Fee</small>
                              <strong className="mono-cell">
                                {formatCrewMoney(alloc.estimatedTotalFee, alloc.currency)}
                              </strong>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <p className="crew-muted-note">
                    No project allocations yet. Operations can assign this profile inside Production → Projects → Crew Allocation.
                  </p>
                )}
              </section>
            </div>
          </div>
        ) : (
          <div className="panel staff-no-selection">
            Select a Freelancer or External Crew member to view their profile, project history, and financial ledger.
          </div>
        )}
      </div>

      {dialog && (
        <StaffFormModal
          member={dialog === "new" ? undefined : dialog}
          onClose={() => setDialog(null)}
          onSubmit={saveStaff}
        />
      )}
    </section>
  );
}
