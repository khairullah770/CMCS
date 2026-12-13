"use client";

import { useState } from "react";
import {
  BarChart3,
  Building2,
  CalendarClock,
  FolderKanban,
  History,
  Package,
  Wrench,
  X,
} from "lucide-react";
import { PageHeader } from "../common/PageHeader";
import { useEquipmentWorkspace } from "../../lib/context/EquipmentContext";
import { Project } from "../../lib/types";
import { EquipmentDashboardTab, EquipmentTabKey } from "./EquipmentDashboardTab";
import { InternalEquipmentTab } from "./InternalEquipmentTab";
import { ExternalRentalsTab } from "./ExternalRentalsTab";
import { CategoriesKitsTab } from "./CategoriesKitsTab";
import { BookingsTab } from "./BookingsTab";
import { MaintenanceTab } from "./MaintenanceTab";

export function EquipmentManagementPage({
  projects = [],
  embedded = false,
}: {
  projects?: Project[];
  embedded?: boolean;
}) {
  const { state, role, canManageOperations, canManageFinancePayments } =
    useEquipmentWorkspace();
  const [activeTab, setActiveTab] = useState<EquipmentTabKey>("dashboard");
  const [showAuditModal, setShowAuditModal] = useState(false);

  const tabs: {
    key: EquipmentTabKey;
    label: string;
    icon: typeof BarChart3;
    badge?: number | string;
  }[] = [
    { key: "dashboard", label: "Dashboard", icon: BarChart3 },
    {
      key: "internal",
      label: "Internal Equipment",
      icon: Package,
      badge: state.internalEquipment.length,
    },
    {
      key: "external",
      label: "External Rentals & Suppliers",
      icon: Building2,
      badge: state.externalRentals.length,
    },
    {
      key: "bookings",
      label: "Project Bookings",
      icon: CalendarClock,
      badge: state.bookings.filter(
        (b) => b.status === "Booked" || b.status === "Collected" || b.status === "In Use",
      ).length,
    },
    {
      key: "categories-kits",
      label: "Rate Cards",
      icon: FolderKanban,
      badge: state.kits.length,
    },
    {
      key: "maintenance",
      label: "Maintenance",
      icon: Wrench,
      badge: state.maintenanceLogs.filter((m) => m.status !== "Completed").length || undefined,
    },
  ];

  const roleHint =
    role === "hoo"
      ? "Operations Manager access: manage internal assets, OB Vans, rate cards, bookings, suppliers, and maintenance."
      : role === "finance"
      ? "Finance access: settle rental payments, additional charges, and refundable security deposits."
      : canManageOperations || canManageFinancePayments
      ? "Executive oversight & workspace administration across equipment operations and finance."
      : "Read-only availability and booking schedule view.";

  return (
    <section className="page-section equipment-page eqp-workspace">
      {embedded ? (
        <div className="resource-subview-bar">
          <div>
            <h2>Equipment Management</h2>
            <p>Unified internal inventory (including OB Vans), external supplier rentals, project conflict prevention, and maintenance.</p>
          </div>
          <div className="res-subview-meta">
            <span className="eqp-role-meta">
              {state.internalEquipment.length} Internal · {state.suppliers.length} Suppliers ·{" "}
              {state.kits.length} Rate Cards
            </span>
            <button
              type="button"
              className="secondary-button eqp-compact-btn"
              onClick={() => setShowAuditModal(true)}
            >
              <History size={14} /> Audit Trail ({state.auditLogs.length})
            </button>
          </div>
        </div>
      ) : (
        <>
          <PageHeader
            eyebrow="RESOURCES / EQUIPMENT ERP"
            title="Equipment Management"
            copy="Unified internal inventory (including OB Vans), external supplier rentals, project conflict prevention, and maintenance."
          />
          <div className="eqp-role-strip">
            <span>{roleHint}</span>
            <div className="eqp-actions">
              <span className="eqp-role-meta">
                {state.internalEquipment.length} Internal · {state.suppliers.length} Suppliers ·{" "}
                {state.kits.length} Rate Cards (Non-Inventory)
              </span>
              <button
                type="button"
                className="secondary-button eqp-compact-btn"
                onClick={() => setShowAuditModal(true)}
              >
                <History size={14} /> Audit Trail ({state.auditLogs.length})
              </button>
            </div>
          </div>
        </>
      )}

      <div className="eqp-subnav" role="tablist" aria-label="Equipment management modules">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`eqp-subnav-tab ${isSelected ? "selected" : ""}`}
              onClick={() => setActiveTab(tab.key)}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span className="eqp-tab-count">{tab.badge}</span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === "dashboard" && (
        <EquipmentDashboardTab onNavigateTab={setActiveTab} />
      )}
      {activeTab === "internal" && <InternalEquipmentTab />}
      {activeTab === "external" && <ExternalRentalsTab projects={projects} />}
      {activeTab === "bookings" && <BookingsTab projects={projects} />}
      {activeTab === "categories-kits" && <CategoriesKitsTab />}
      {activeTab === "maintenance" && <MaintenanceTab />}

      {showAuditModal && (
        <div className="dialog-backdrop" role="presentation">
          <div className="dialog eqp-modal-wide" role="dialog" aria-modal="true">
            <div className="dialog-head">
              <div>
                <span className="eyebrow">IMMUTABLE WORKSPACE HISTORY</span>
                <h2>Equipment Audit Log</h2>
                <p>Recent changes across internal assets, external rentals, payments, and bookings.</p>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setShowAuditModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="eqp-audit-list">
              {state.auditLogs.map((entry) => (
                <div className="eqp-audit-row" key={entry.id}>
                  <div>
                    <div className="eqp-feed-title">
                      <span className="eqp-cat-tag">{entry.entityType}</span>
                      <strong>{entry.entityLabel}</strong>
                    </div>
                    <p>{entry.summary}</p>
                    <small>
                      {entry.action} by <strong>{entry.actorName}</strong> ({entry.actorRole})
                    </small>
                  </div>
                  <span className="eqp-code-mono">
                    {entry.createdAt.slice(0, 16).replace("T", " ")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
