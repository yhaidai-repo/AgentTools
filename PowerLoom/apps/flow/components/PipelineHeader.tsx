"use client";

import type { PipelineActions } from "@/models/PipelineActions";
import type { PopoverAnchor } from "@/models/PopoverAnchor";
import type { PipelineView } from "@/models/PipelineView";
import type { RunningExecution } from "@/models/RunningExecution";
import { KindSwitch } from "./KindSwitch";
import { PipelineSettings } from "./PipelineSettings";
import { RunningExecutionChip } from "./RunningExecutionChip";

// The header of a pipeline's group: its name, while folded how many agents it holds, an unsaved dot and a chip linking to
// the execution that runs now. Collapse (a chevron: down when open, right when folded), Save (only when changed), Run (a
// play icon opening the Run popover under it) and delete show on hover, on focus or while
// one of its nodes is selected; the chevron of a folded pipeline always shows, as the way to unfold it. The bar moves the
// group like the rest of the frame; its controls are `nodrag`.
export function PipelineHeader({ view, actions }: HeaderPartProps) {
  return (
    <div className="pipeline-header" onPointerDown={() => actions.focus(view.id)}>
      <input className="name nodrag" size={nameSize(view.name)} value={view.name} onChange={(event) => actions.rename(view.id, event.target.value)} placeholder="Pipeline name" aria-label="Pipeline name" />
      {!view.collapsed && <input className="description nodrag" value={view.settings.description} maxLength={DESCRIPTION_MAX_LENGTH} onChange={(event) => actions.setSettings(view.id, { description: event.target.value })} placeholder="What is this flow for?" aria-label="What this flow is for" />}
      {view.collapsed && <AgentSummary count={view.agentCount} />}
      {!view.collapsed && <PipelineSettings view={view} actions={actions} />}
      {view.dirty && <UnsavedDot saved={view.saved} />}
      {view.running && <RunningExecutionChip running={view.running} className="nodrag" />}
      <div className="pipeline-controls reveal">
        <CollapseButton view={view} actions={actions} />
        {view.dirty && <SaveButton view={view} actions={actions} />}
        {view.dirty && view.saved && <RevertButton view={view} actions={actions} />}
        <RunButton view={view} actions={actions} />
      </div>
      {!view.collapsed && <KindSwitch view={view} actions={actions} />}
      <span className="spacer" />
      <DeleteButton view={view} actions={actions} />
    </div>
  );
}

const NAME_MIN_SIZE = 12;
const DESCRIPTION_MAX_LENGTH = 200;

interface HeaderPartProps {
  view: PipelineView;
  actions: PipelineActions;
}

function CollapseButton({ view, actions }: HeaderPartProps) {
  const label = view.collapsed ? "Show the pipeline" : "Show the header only";

  return (
    <button type="button" className="icon-button collapse reveal nodrag" onClick={() => actions.toggleCollapsed(view.id)} title={label} aria-label={label} aria-expanded={!view.collapsed}>
      <ChevronIcon />
    </button>
  );
}

// Points down; the stylesheet turns it to the right while the pipeline is folded.
function ChevronIcon() {
  return (
    <svg className="chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6l4 4 4-4" />
    </svg>
  );
}

function AgentSummary({ count }: { count: number }) {
  return <span className="agent-summary">· {count} {count === 1 ? "agent" : "agents"}</span>;
}

function UnsavedDot({ saved }: { saved: boolean }) {
  const text = saved ? "Unsaved changes" : "Not saved yet";

  return <span className="unsaved-dot" role="img" title={text} aria-label={text} />;
}

function SaveButton({ view, actions }: HeaderPartProps) {
  const label = view.busy ? "Saving…" : "Save";

  return (
    <button type="button" className="icon-button save reveal nodrag" onClick={() => actions.save(view.id)} disabled={view.busy} title={label} aria-label={label}>
      <SaveIcon />
    </button>
  );
}

function SaveIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8.5l3.2 3.2L13 4.8" />
    </svg>
  );
}

function RevertButton({ view, actions }: HeaderPartProps) {
  const label = "Discard changes";

  return (
    <button type="button" className="icon-button revert reveal nodrag" onClick={() => actions.revert(view.id)} disabled={view.busy} title={label} aria-label={label}>
      <UndoIcon />
    </button>
  );
}

function UndoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 3.5 3 6.5l3 3M3.5 6.5h6.2a3.3 3.3 0 0 1 0 6.6H7" />
    </svg>
  );
}

function RunButton({ view, actions }: HeaderPartProps) {
  const disabled = view.busy || !view.saved || view.dirty;
  const label = disabled ? "Save first" : "Run…";

  return (
    <button type="button" className="icon-button run reveal nodrag" onClick={(event) => actions.run(view.id, anchorUnder(event.currentTarget))} disabled={disabled} title={label} aria-label={label}>
      <PlayIcon />
    </button>
  );
}

function anchorUnder(element: HTMLElement): PopoverAnchor {
  const box = element.getBoundingClientRect();

  return { top: box.bottom, left: box.left };
}

function PlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M5 3.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L5.9 2.7a.6.6 0 0 0-.9.5Z" />
    </svg>
  );
}

function DeleteButton({ view, actions }: HeaderPartProps) {
  const isRunning = view.saved && view.runningExecutionId !== null;
  const label = deleteLabel(view, isRunning);

  return (
    <button type="button" className="icon-button delete reveal nodrag" onClick={() => actions.remove(view.id)} disabled={view.busy || isRunning} title={label} aria-label={label}>
      <TrashIcon />
    </button>
  );
}

function deleteLabel(view: PipelineView, isRunning: boolean): string {
  if (isRunning) {
    return "Cancel the running execution first";
  }

  return view.saved ? "Delete" : "Discard";
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 4h11M6.5 4V2.5h3V4M4 4l.7 9.5h6.6L12 4M6.75 7v4M9.25 7v4" />
    </svg>
  );
}

// The input's width where `field-sizing: content` is not supported: the name's length, never narrower than the placeholder.
function nameSize(name: string): number {
  return Math.max(NAME_MIN_SIZE, name.length + 1);
}
