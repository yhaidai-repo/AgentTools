"use client";

import Link from "next/link";
import { formatTime } from "@/lib/format";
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
      {view.runningExecutionId && <ExecutionChip executionId={view.runningExecutionId} />}
      <span className="spacer" />
      <button type="button" className="small nodrag" onClick={() => actions.save(view.id)} disabled={view.busy || !view.dirty}>{view.busy ? "Working…" : "Save"}</button>
      <button type="button" className="secondary small nodrag" onClick={() => actions.run(view.id)} disabled={runDisabled} title={runDisabled ? "Save first" : "Run the saved pipeline for a PBI or a task"}>Run</button>
      <button type="button" className="secondary small nodrag" onClick={() => actions.openSchedules(view.id)} disabled={view.busy || !view.saved} title={view.saved ? "Schedules of this pipeline" : "Save first"}>Schedules</button>
      <button type="button" className="danger small nodrag" onClick={() => actions.remove(view.id)} disabled={view.busy}>{view.saved ? "Delete" : "Discard"}</button>
    </div>
  );
}

function ExecutionChip({ executionId }: { executionId: string }) {
  return (
    <Link href={`/executions/${encodeURIComponent(executionId)}`} className="badge running nodrag" title="The execution that runs now">
      {executionId} running
    </Link>
  );
}

function stateText(view: PipelineView): string {
  if (!view.saved || view.savedAt === null) {
    return "not saved yet";
  }

  return `v${view.version} · saved ${formatTime(view.savedAt)}${view.dirty ? " · unsaved changes" : ""}`;
}
