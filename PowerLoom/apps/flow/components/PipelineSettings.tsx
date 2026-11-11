"use client";

import { Dropdown } from "@powerloom/ui";
import type { FlowTrigger } from "@powerloom/db/src/models/FlowTrigger";
import { APPROVAL_LABELS, APPROVAL_MODES, FLOW_TRIGGERS, sharedTriggerNote, triggerName } from "@/lib/flowSettings";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineView } from "@/models/PipelineView";
import { TriggerIcon } from "./TriggerIcon";

const TRIGGER_CHOICES: readonly (FlowTrigger | null)[] = [null, ...FLOW_TRIGGERS];

interface SettingsProps {
  view: PipelineView;
  actions: PipelineActions;
}

// The flow's own settings in its header (user decision 2026-11-09), in the canvas's minimal look (user decision 2026-11-11):
// the pages' pill dropdown (as the Tasks page's filters) with a lightning icon and the trigger's name, picking the sync event
// that starts the flow (None = by hand only); the icon is lit while one is set, with an amber dot while other flows share it (each event starts a paid run in each, said on hover); and an Ask | Auto switch,
// whether a person approves each step, for every execution. Saved with the pipeline. The canvas has no ui-views scope, so
// the trigger's menu carries it: the shared dropdown's look is scoped to it.
export function PipelineSettings({ view, actions }: SettingsProps) {
  return (
    <>
      <TriggerMenu view={view} actions={actions} />
      <ApprovalSwitch view={view} actions={actions} />
    </>
  );
}

function TriggerMenu({ view, actions }: SettingsProps) {
  const trigger = view.settings.trigger;
  const note = sharedTriggerNote(view.sharedTrigger);
  const title = note === null ? `Trigger: ${triggerName(trigger)}` : `Trigger: ${triggerName(trigger)}. ${note}`;
  const choose = (choice: FlowTrigger | null) => actions.setSettings(view.id, { trigger: choice });

  return (
    <div className="trigger-menu nodrag ui-views" title={title}>
      <Dropdown trigger={<><TriggerIcon on={trigger !== null} shared={note !== null} />{triggerName(trigger)}</>} label={title} pill>
        {TRIGGER_CHOICES.map((choice) => <TriggerItem key={choice ?? "none"} choice={choice} current={trigger} disabled={view.busy} onChoose={choose} />)}
      </Dropdown>
    </div>
  );
}

function TriggerItem({ choice, current, disabled, onChoose }: { choice: FlowTrigger | null; current: FlowTrigger | null; disabled: boolean; onChoose(choice: FlowTrigger | null): void }) {
  const isCurrent = choice === current;

  return (
    <button type="button" role="menuitemradio" aria-checked={isCurrent} className={`menu-item${isCurrent ? " current" : ""}`} disabled={disabled} onClick={() => onChoose(choice)}>
      {triggerName(choice)}
    </button>
  );
}

function ApprovalSwitch({ view, actions }: SettingsProps) {
  return (
    <div className="approval-switch nodrag" role="group" aria-label="Approval" title="Ask: a person approves the plan before implementation">
      {APPROVAL_MODES.map((mode) => (
        <button key={mode} type="button" className={`approval-option${mode === view.settings.approval ? " active" : ""}`} aria-pressed={mode === view.settings.approval} disabled={view.busy} onClick={() => actions.setSettings(view.id, { approval: mode })}>
          {APPROVAL_LABELS[mode]}
        </button>
      ))}
    </div>
  );
}
