"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LocalTime } from "@powerloom/ui";
import { APPROVAL_MODES, type ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineView } from "@/models/PipelineView";

// The header of a pipeline's group: its name, version and unsaved mark, Save, Run, Schedules, collapse, delete and a chip
// linking to the execution that runs now. The bar is the group's drag handle; its controls are `nodrag`.
export function PipelineHeader({ view, actions }: { view: PipelineView; actions: PipelineActions }) {
  const runDisabled = view.busy || !view.saved || view.dirty;

  return (
    <div className="pipeline-header" onPointerDown={() => actions.focus(view.id)}>
      <button type="button" className="secondary small nodrag collapse" onClick={() => actions.toggleCollapsed(view.id)} title={view.collapsed ? "Show the pipeline" : "Show the header only"} aria-expanded={!view.collapsed}>
        {view.collapsed ? "▸" : "▾"}
      </button>
      <input className="name nodrag" value={view.name} onChange={(event) => actions.rename(view.id, event.target.value)} placeholder="Pipeline name" aria-label="Pipeline name" />
      <span className={`state${view.dirty ? " dirty" : ""}`}>{stateText(view)}</span>
      <label className="approval nodrag" title={APPROVAL_HINTS[view.approval]}>
        <span>Approval</span>
        <select value={view.approval} onChange={(event) => actions.setApproval(view.id, event.target.value as ApprovalMode)} disabled={view.busy} aria-label="Approval mode">
          {APPROVAL_MODES.map((mode) => <option key={mode} value={mode}>{APPROVAL_LABELS[mode]}</option>)}
        </select>
      </label>
      {view.runningExecutionId && <ExecutionChip executionId={view.runningExecutionId} />}
      <span className="spacer" />
      <button type="button" className="small nodrag" onClick={() => actions.save(view.id)} disabled={view.busy || !view.dirty}>{view.busy ? "Working…" : "Save"}</button>
      <button type="button" className="secondary small nodrag" onClick={() => actions.run(view.id)} disabled={runDisabled} title={runDisabled ? "Save first" : "Run the saved pipeline for a PBI or a task"}>Run</button>
      {view.saved && <Link href={`/runs?flow=${encodeURIComponent(view.id)}`} className="button-link small nodrag" title="The runs of this pipeline's executions">Runs</Link>}
      {view.saved && <Link href={`/tasks?flow=${encodeURIComponent(view.id)}`} className="button-link small nodrag" title="The tasks of this pipeline's executions">Tasks</Link>}
      <button type="button" className="secondary small nodrag" onClick={() => actions.openSchedules(view.id)} disabled={view.busy || !view.saved} title={view.saved ? "Schedules of this pipeline" : "Save first"}>Schedules</button>
      <button type="button" className="danger small nodrag" onClick={() => actions.remove(view.id)} disabled={view.busy}>{view.saved ? "Delete" : "Discard"}</button>
    </div>
  );
}

const APPROVAL_LABELS: Record<ApprovalMode, string> = { ask: "Ask", auto: "Auto" };

const APPROVAL_HINTS: Record<ApprovalMode, string> = {
  ask: "Ask for approval: a person approves the plan before the next step starts",
  auto: "Auto: the next step starts without a review",
};

function ExecutionChip({ executionId }: { executionId: string }) {
  return (
    <Link href={`/executions/${encodeURIComponent(executionId)}`} className="badge running nodrag" title="The execution that runs now">
      {executionId} running
    </Link>
  );
}

function stateText(view: PipelineView): ReactNode {
  if (!view.saved || view.savedAt === null) {
    return "not saved yet";
  }

  return <>v{view.version} · saved <LocalTime date={view.savedAt} />{view.dirty ? " · unsaved changes" : ""}</>;
}
