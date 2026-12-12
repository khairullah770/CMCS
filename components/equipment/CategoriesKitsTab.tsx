"use client";

import { FormEvent, useState } from "react";
import {
  AlertTriangle,
  Edit3,
  Info,
  Layers,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useEquipmentWorkspace } from "../../lib/context/EquipmentContext";
import { EquipmentKit, EquipmentKitItem } from "../../lib/equipment-types";

function KitModal({
  kit,
  onClose,
}: {
  kit?: EquipmentKit;
  onClose: () => void;
}) {
  const { state, saveKit } = useEquipmentWorkspace();
  const [name, setName] = useState(kit?.name ?? "");
  const [description, setDescription] = useState(kit?.description ?? "");
  const [notes, setNotes] = useState(kit?.notes ?? "");
  const [items, setItems] = useState<EquipmentKitItem[]>(kit?.items ?? []);
  const [selectedEqId, setSelectedEqId] = useState(
    state.internalEquipment[0]?.id ?? "",
  );
  const [itemQty, setItemQty] = useState("1");
  const [error, setError] = useState("");

  function addItemToKit() {
    if (!selectedEqId) return;
    const qty = Math.max(1, Number(itemQty) || 1);
    setItems((prev) => {
      const existing = prev.find((i) => i.internalEquipmentId === selectedEqId);
      if (existing) {
        return prev.map((i) =>
          i.internalEquipmentId === selectedEqId
            ? { ...i, quantity: i.quantity + qty }
            : i,
        );
      }
      return [...prev, { internalEquipmentId: selectedEqId, quantity: qty }];
    });
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((i) => i.internalEquipmentId !== id));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const res = saveKit({
      id: kit?.id,
      code: kit?.code,
      name: name.trim(),
      category: "",
      description: description.trim(),
      items,
      notes: notes.trim(),
      isActive: true,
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
            <span className="eyebrow">{kit ? kit.code : "NEW RATE CARD"}</span>
            <h2>{kit ? `Edit ${kit.name}` : "Create Rate Card"}</h2>
            <p>
              Rate cards bundle physical internal equipment for fast project booking without adding
              extra inventory counts.
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="dialog-form" onSubmit={submit}>
          <div className="eqp-form-grid">
            <label>
              <span>Rate Card Name *</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Documentary 2-Camera ENG Rate Card"
              />
            </label>
            <label>
              <span>Description</span>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Summary of shoot use-case"
              />
            </label>
          </div>

          <div className="eqp-subpanel">
            <div className="eqp-subpanel-head">
              <Layers size={15} />
              <strong>Bundled Physical Equipment ({items.length})</strong>
            </div>
            <div className="eqp-inline-builder">
              <select
                value={selectedEqId}
                onChange={(e) => setSelectedEqId(e.target.value)}
              >
                {state.internalEquipment.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.code} · {eq.name} (Owned: {eq.quantity})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                value={itemQty}
                onChange={(e) => setItemQty(e.target.value)}
                style={{ maxWidth: 90 }}
                aria-label="Quantity per rate card"
              />
              <button
                type="button"
                className="secondary-button"
                onClick={addItemToKit}
              >
                <Plus size={14} /> Add to Rate Card
              </button>
            </div>

            <div className="eqp-kit-items-list">
              {items.map((ki) => {
                const eq = state.internalEquipment.find(
                  (i) => i.id === ki.internalEquipmentId,
                );
                return (
                  <div className="eqp-mini-row" key={ki.internalEquipmentId}>
                    <div>
                      <strong>{eq?.name || ki.internalEquipmentId}</strong>
                      <small>
                        {eq?.code} · {ki.quantity} unit(s) per rate card
                      </small>
                    </div>
                    <button
                      type="button"
                      className="icon-button danger-text"
                      onClick={() => removeItem(ki.internalEquipmentId)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
              {items.length === 0 && (
                <p className="eqp-muted-text">Add internal items above to form this rate card.</p>
              )}
            </div>
          </div>

          <label>
            <span>Notes</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>

          {error && <p className="field-error">{error}</p>}

          <div className="dialog-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-button">
              {kit ? "Save Rate Card Changes" : "Save Rate Card"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function CategoriesKitsTab() {
  const {
    state,
    canManageOperations,
    deleteKit,
  } = useEquipmentWorkspace();

  const [kitModal, setKitModal] = useState<EquipmentKit | "new" | null>(null);
  const [error, setError] = useState("");

  function handleDeleteKit(id: string) {
    const res = deleteKit(id);
    if (!res.ok) setError(res.error);
    else setError("");
  }

  return (
    <div className="eqp-tab-stack">
      <div className="eqp-alert-banner is-info">
        <Info size={16} />
        <span>
          <strong>Inventory Integrity Rule:</strong> Rate Cards are virtual booking packages.
          Creating rate cards never inflates or duplicates CMCS physical unit counts.
        </span>
      </div>

      {error && (
        <div className="eqp-alert-banner is-error">
          <AlertTriangle size={16} />
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}

      <section className="panel eqp-panel-card">
        <div className="eqp-panel-header">
          <div>
            <h3>Rate Cards ({state.kits.length})</h3>
            <p>Bundle company-owned items for rapid project allocation & conflict checks</p>
          </div>
          {canManageOperations && (
            <button
              type="button"
              className="primary-button eqp-compact-btn"
              onClick={() => setKitModal("new")}
            >
              <Plus size={14} /> Create Rate Card
            </button>
          )}
        </div>

        <div className="eqp-feed-list">
          {state.kits.map((kit) => (
            <div className="eqp-kit-card" key={kit.id}>
              <div className="eqp-kit-card-head">
                <div>
                  <span className="eqp-code-mono">
                    {kit.code} · Virtual Rate Card
                  </span>
                  <h4>{kit.name}</h4>
                  <small>{kit.description}</small>
                </div>
                {canManageOperations && (
                  <div className="eqp-actions">
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setKitModal(kit)}
                      aria-label={`Edit ${kit.name}`}
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-button danger-text"
                      onClick={() => handleDeleteKit(kit.id)}
                      aria-label={`Delete ${kit.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
              <div className="eqp-kit-member-list">
                {kit.items.map((ki) => {
                  const eq = state.internalEquipment.find(
                    (e) => e.id === ki.internalEquipmentId,
                  );
                  return (
                    <span className="eqp-kit-chip" key={ki.internalEquipmentId}>
                      {ki.quantity}× {eq?.name || ki.internalEquipmentId}
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {kitModal && (
        <KitModal
          kit={kitModal === "new" ? undefined : kitModal}
          onClose={() => setKitModal(null)}
        />
      )}
    </div>
  );
}
