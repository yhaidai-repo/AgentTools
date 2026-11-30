import { APPROVAL_MODES, type ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";
import { approvalHint } from "../lib/approvalHint";

const APPROVAL_LABELS: Record<ApprovalMode, string> = { ask: "Ask", auto: "Auto" };

// A new task's run config approval (user decision 2026-11-09): approval belongs to the task, and a flow run for the task
// takes it. Posted as `approval`. The hint says what Ask means for the chosen type.
export function ApprovalPanel({ value, type, onChange }: { value: ApprovalMode; type: string; onChange: (mode: ApprovalMode) => void }) {
  return (
    <div className="panel new-pbi-side">
      <span className="field-label">Approval <small>{approvalHint(type)}</small></span>
      <input type="hidden" name="approval" value={value} />
      <div className="pill-switch">
        {APPROVAL_MODES.map((mode) => <button key={mode} type="button" className={mode === value ? "on" : undefined} onClick={() => onChange(mode)}>{APPROVAL_LABELS[mode]}</button>)}
      </div>
    </div>
  );
}
