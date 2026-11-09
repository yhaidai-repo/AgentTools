"use client";

import { APPROVAL_LABELS, APPROVAL_MODES, FLOW_TRIGGERS, TRIGGER_LABELS, sharedTriggerNote, triggerOf, triggerValue } from "@/lib/flowSettings";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineView } from "@/models/PipelineView";

// The flow's own settings in its header (user decision 2026-11-09): the sync event that starts it (None = by hand only) and
// whether a person approves each step (Ask) or not (Auto), for every execution, by hand or by a trigger. Saved with the pipeline.
// While other flows have the same trigger, a note says each event starts a paid run in each.
export function PipelineSettings({ view, actions }: { view: PipelineView; actions: PipelineActions }) {
  const note = sharedTriggerNote(view.sharedTrigger);

  return (
    <>
      <select className="nodrag" value={triggerValue(view.settings.trigger)} onChange={(event) => actions.setSettings(view.id, { trigger: triggerOf(event.target.value) })} disabled={view.busy} title="The sync event that starts this flow" aria-label="Trigger">
        <option value="">Trigger: none</option>
        {FLOW_TRIGGERS.map((trigger) => <option key={trigger} value={trigger}>{TRIGGER_LABELS[trigger]}</option>)}
      </select>
      <select className="nodrag" value={view.settings.approval} onChange={(event) => actions.setSettings(view.id, { approval: event.target.value === "auto" ? "auto" : "ask" })} disabled={view.busy} title="Ask: a person approves the plan before implementation" aria-label="Approval">
        {APPROVAL_MODES.map((mode) => <option key={mode} value={mode}>Approval: {APPROVAL_LABELS[mode]}</option>)}
      </select>
      {note && <span className="trigger-note" role="note">{note}</span>}
    </>
  );
}
