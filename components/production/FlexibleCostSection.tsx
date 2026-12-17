"use client";

import React, { useMemo, useState } from "react";
import { Check, Edit3, Plus, Trash2, X } from "lucide-react";
import type { FlexibleCostItem } from "../../lib/types";
import type { ProjectCurrency } from "../../lib/project-types";
import { computeFlexibleCostSubtotal, round2 } from "../../lib/project-logic";

export interface FlexibleCostSectionProps {
  sectionKey: "logistics" | "additional";
  title: string;
  description: string;
  namePlaceholder: string;
  subtotalLabel: string;
  currency: ProjectCurrency;
  items: FlexibleCostItem[];
  onChange: (nextItems: FlexibleCostItem[]) => void;
  formatMoney: (amount: number, currency: ProjectCurrency) => string;
}

export function FlexibleCostSection({
  sectionKey,
  title,
  description,
  namePlaceholder,
  subtotalLabel,
  currency,
  items,
  onChange,
  formatMoney,
}: FlexibleCostSectionProps) {
  const [newName, setNewName] = useState("");
  const [newCost, setNewCost] = useState("");
  const [formError, setFormError] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCost, setEditCost] = useState("");
  const [editError, setEditError] = useState("");

  const subtotal = useMemo(() => computeFlexibleCostSubtotal(items), [items]);

  function handleAdd() {
    const trimmedName = newName.trim();
    if (!trimmedName) {
      setFormError("Enter an expense name before adding.");
      return;
    }
    const parsedCost = Number(newCost === "" ? 0 : newCost);
    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      setFormError("Cost must be a valid number of 0 or more.");
      return;
    }
    const created: FlexibleCostItem = {
      id: `${sectionKey}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmedName,
      cost: round2(parsedCost),
    };
    onChange([...items, created]);
    setNewName("");
    setNewCost("");
    setFormError("");
  }

  function startEdit(item: FlexibleCostItem) {
    setEditingId(item.id);
    setEditName(item.name);
    setEditCost(String(item.cost));
    setEditError("");
  }

  function cancelEdit() {
    setEditingId(null);
    setEditName("");
    setEditCost("");
    setEditError("");
  }

  function saveEdit(itemId: string) {
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditError("Expense name cannot be empty.");
      return;
    }
    const parsedCost = Number(editCost === "" ? 0 : editCost);
    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      setEditError("Cost must be 0 or greater.");
      return;
    }
    onChange(
      items.map((item) =>
        item.id === itemId
          ? { ...item, name: trimmedName, cost: round2(parsedCost) }
          : item,
      ),
    );
    cancelEdit();
  }

  function handleDelete(itemId: string) {
    if (editingId === itemId) {
      cancelEdit();
    }
    onChange(items.filter((item) => item.id !== itemId));
  }

  return (
    <div
      className="pw-subsection pw-flex-cost-subsection"
      aria-label={title}
      data-flexible-cost-section={sectionKey}
    >
      <div className="pw-flex-cost-head">
        <div>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
        <div className="pw-flex-cost-subtotal-pill tabular-nums">
          <span>{subtotalLabel}</span>
          <strong>{formatMoney(subtotal, currency)}</strong>
        </div>
      </div>

      {/* Add Item Bar */}
      <div className="pw-flex-cost-add-row">
        <label className="pw-flex-cost-field-name">
          <span>Expense Name</span>
          <input
            type="text"
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              if (formError) setFormError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
                handleAdd();
              }
            }}
            placeholder={namePlaceholder}
            aria-label={`${title} item name`}
          />
        </label>
        <label className="pw-flex-cost-field-cost">
          <span>Cost ({currency})</span>
          <input
            type="number"
            min={0}
            step="any"
            value={newCost}
            onChange={(e) => {
              setNewCost(e.target.value);
              if (formError) setFormError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
                handleAdd();
              }
            }}
            placeholder="0.00"
            aria-label={`${title} item cost`}
          />
        </label>
        <button
          type="button"
          className="button button-primary pw-flex-cost-add-btn"
          onClick={handleAdd}
        >
          <Plus size={14} /> Add Item
        </button>
      </div>

      {formError && <p className="pw-flex-cost-error">{formError}</p>}

      {items.length > 0 ? (
        <div className="pw-fin-table-wrap">
          <table className="pw-fin-table pw-flex-cost-table tabular-nums">
            <thead>
              <tr>
                <th style={{ width: "44px" }}>#</th>
                <th>Item Name</th>
                <th style={{ width: "180px" }}>Cost ({currency})</th>
                <th style={{ width: "180px", textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => {
                const isEditing = editingId === item.id;
                return (
                  <tr key={item.id}>
                    <td>{idx + 1}</td>
                    <td>
                      {isEditing ? (
                        <input
                          type="text"
                          className="pw-flex-cost-inline-input"
                          value={editName}
                          onChange={(e) => {
                            setEditName(e.target.value);
                            if (editError) setEditError("");
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              e.stopPropagation();
                              saveEdit(item.id);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelEdit();
                            }
                          }}
                          aria-label={`Edit ${title} item name`}
                        />
                      ) : (
                        <strong>{item.name}</strong>
                      )}
                    </td>
                    <td>
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          className="pw-flex-cost-inline-input"
                          value={editCost}
                          onChange={(e) => {
                            setEditCost(e.target.value);
                            if (editError) setEditError("");
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              e.stopPropagation();
                              saveEdit(item.id);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelEdit();
                            }
                          }}
                          aria-label={`Edit ${title} item cost`}
                        />
                      ) : (
                        <span>{formatMoney(item.cost, currency)}</span>
                      )}
                    </td>
                    <td>
                      <div className="pw-flex-cost-row-actions">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              className="button button-primary pw-flex-cost-action-btn"
                              onClick={() => saveEdit(item.id)}
                              aria-label={`Save ${item.name}`}
                            >
                              <Check size={13} /> Save
                            </button>
                            <button
                              type="button"
                              className="button button-secondary pw-flex-cost-action-btn"
                              onClick={cancelEdit}
                              aria-label="Cancel edit"
                            >
                              <X size={13} /> Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="button button-secondary pw-flex-cost-action-btn"
                              onClick={() => startEdit(item)}
                              aria-label={`Edit ${item.name}`}
                            >
                              <Edit3 size={13} /> Edit
                            </button>
                            <button
                              type="button"
                              className="button button-secondary pw-flex-cost-action-btn pw-flex-cost-delete-btn"
                              onClick={() => handleDelete(item.id)}
                              aria-label={`Delete ${item.name}`}
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>
                  {subtotalLabel} ({items.length} {items.length === 1 ? "item" : "items"})
                </td>
                <td>
                  <strong>{formatMoney(subtotal, currency)}</strong>
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
          {editError && <p className="pw-flex-cost-error">{editError}</p>}
        </div>
      ) : (
        <div className="pw-flex-cost-empty">
          No {title.toLowerCase()} items added yet. Enter any item name and cost above and click{" "}
          <strong>Add Item</strong>.
        </div>
      )}
    </div>
  );
}
