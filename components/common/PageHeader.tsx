import React from "react";
import { Plus } from "lucide-react";

function formatEyebrow(value: string) {
  if (value !== value.toLocaleUpperCase()) return value;

  return value
    .toLocaleLowerCase()
    .replace(/^[a-z]/, (letter) => letter.toLocaleUpperCase())
    .replace(/\b(ceo|cmcs|hoo|api|hr|it)\b/gi, (acronym) =>
      acronym.toLocaleUpperCase(),
    );
}

export function PageHeader({
  eyebrow,
  title,
  copy,
  action,
  onAction,
}: {
  eyebrow: string;
  title: string;
  copy: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <section className="page-heading">
      <div>
        {eyebrow && <span className="eyebrow">{formatEyebrow(eyebrow)}</span>}
        <h1>{title}</h1>
        {copy && <p>{copy}</p>}
      </div>
      {action && (
        <button className="button button-primary" onClick={onAction}>
          <Plus size={16} />
          {action}
        </button>
      )}
    </section>
  );
}
