import { BACKLOG_ITEM_TYPE, BUG_TYPE, TASK_TYPE } from "@powerloom/core/src/pbiTypes";
import type { ReactNode } from "react";
import type { PbiKind } from "../models/PbiKind";

const KINDS: { value: PbiKind; label: string; tag: string }[] = [
  { value: BACKLOG_ITEM_TYPE, label: "PBI", tag: "pbi" },
  { value: BUG_TYPE, label: "Bug", tag: "bug" },
  { value: TASK_TYPE, label: "Task", tag: "task" },
];

// The first panel of both New PBI forms, so the pills stay in place when they switch the form. Called "Item", apart from
// the task form's "Agent work".
export function KindPanel({ kind, onKind, children }: { kind: PbiKind; onKind: (kind: PbiKind) => void; children?: ReactNode }) {
  return (
    <div className="panel new-pbi-side">
      <span className="field-label">Item</span>
      <div className="pill-switch" role="group" aria-label="Item">
        {KINDS.map((choice) => <button key={choice.value} type="button" className={choice.value === kind ? `on ${choice.tag}` : undefined} aria-pressed={choice.value === kind} onClick={() => onKind(choice.value)}>{choice.label}</button>)}
      </div>
      {children}
    </div>
  );
}
