"use client";

import Link from "next/link";
import { APPROVAL_MODES, type ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineView } from "@/models/PipelineView";

// The header of a pipeline's group: its name, an unsaved dot and a chip linking to the execution that runs now. Collapse,
// Save, Run, the approval mode and delete show on hover, on focus or while one of its nodes is selected. The bar is the
// group's drag handle; its controls are `nodrag`.
export function PipelineHeader({ view, actions }: HeaderPartProps) {
  return (
    <div className="pipeline-header" onPointerDown={() => actions.focus(view.id)}>
      <input className="name nodrag" size={nameSize(view.name)} value={view.name} onChange={(event) => actions.rename(view.id, event.target.value)} placeholder="Pipeline name" aria-label="Pipeline name" />
      {view.dirty && <UnsavedDot saved={view.saved} />}
      {view.runningExecutionId && <ExecutionChip executionId={view.runningExecutionId} />}
      <div className="pipeline-controls reveal">
        <CollapseButton view={view} actions={actions} />
        {view.dirty && <SaveButton view={view} actions={actions} />}
        <RunButton view={view} actions={actions} />
        <ApprovalSelect view={view} actions={actions} />
      </div>
      <span className="spacer" />
      <DeleteButton view={view} actions={actions} />
    </div>
  );
}

const APPROVAL_LABELS: Record<ApprovalMode, string> = { ask: "Ask", auto: "Auto" };

const APPROVAL_HINTS: Record<ApprovalMode, string> = {
  ask: "Ask for approval: a person approves the plan before the next step starts",
  auto: "Auto: the next step starts without a review",
};

const NAME_MIN_SIZE = 12;

interface HeaderPartProps {
  view: PipelineView;
  actions: PipelineActions;
}

function CollapseButton({ view, actions }: HeaderPartProps) {
  const label = view.collapsed ? "Show the pipeline" : "Show the header only";

  return (
    <button type="button" className="icon-button reveal nodrag" onClick={() => actions.toggleCollapsed(view.id)} title={label} aria-label={label} aria-expanded={!view.collapsed}>
      {view.collapsed ? "▸" : "▾"}
    </button>
  );
}

function UnsavedDot({ saved }: { saved: boolean }) {
  const text = saved ? "Unsaved changes" : "Not saved yet";

  return <span className="unsaved-dot" role="img" title={text} aria-label={text} />;
}

function SaveButton({ view, actions }: HeaderPartProps) {
  return (
    <button type="button" className="small nodrag" onClick={() => actions.save(view.id)} disabled={view.busy}>
      {view.busy ? "Saving…" : "Save"}
    </button>
  );
}

function RunButton({ view, actions }: HeaderPartProps) {
  const disabled = view.busy || !view.saved || view.dirty;

  return (
    <button type="button" className="secondary small nodrag" onClick={() => actions.run(view.id)} disabled={disabled} title={disabled ? "Save first" : "Run the saved pipeline for a PBI or a task"}>
      Run
    </button>
  );
}

function ApprovalSelect({ view, actions }: HeaderPartProps) {
  return (
    <select className="approval nodrag" value={view.approval} onChange={(event) => actions.setApproval(view.id, event.target.value as ApprovalMode)} disabled={view.busy} title={APPROVAL_HINTS[view.approval]} aria-label="Approval mode">
      {APPROVAL_MODES.map((mode) => <option key={mode} value={mode}>{APPROVAL_LABELS[mode]}</option>)}
    </select>
  );
}

function DeleteButton({ view, actions }: HeaderPartProps) {
  const label = view.saved ? "Delete" : "Discard";

  return (
    <button type="button" className="icon-button delete reveal nodrag" onClick={() => actions.remove(view.id)} disabled={view.busy} title={label} aria-label={label}>
      <TrashIcon />
    </button>
  );
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 4h11M6.5 4V2.5h3V4M4 4l.7 9.5h6.6L12 4M6.75 7v4M9.25 7v4" />
    </svg>
  );
}

function ExecutionChip({ executionId }: { executionId: string }) {
  return (
    <Link href={`/executions/${encodeURIComponent(executionId)}`} className="badge running nodrag" title="The execution that runs now">
      {executionId} running
    </Link>
  );
}

// The input's width where `field-sizing: content` is not supported: the name's length, never narrower than the placeholder.
function nameSize(name: string): number {
  return Math.max(NAME_MIN_SIZE, name.length + 1);
}
