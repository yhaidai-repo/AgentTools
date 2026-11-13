"use client";

import { Dropdown } from "@powerloom/ui";
import { MAIL_TRIGGER, type FlowTrigger, type MailTriggerFilter } from "@powerloom/db/src/models/FlowTrigger";
import { isMailboxRemoved } from "@/lib/mailFilter";
import { APPROVAL_LABELS, APPROVAL_MODES, FLOW_TRIGGERS, sharedTriggerNote, triggerName, triggerSummary } from "@/lib/flowSettings";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineView } from "@/models/PipelineView";
import { MailTriggerFilterFields } from "./MailTriggerFilterFields";
import { useMailboxes } from "./PipelineContext";
import { TriggerIcon } from "./TriggerIcon";

const TRIGGER_CHOICES: readonly (FlowTrigger | null)[] = [null, ...FLOW_TRIGGERS];

interface SettingsProps {
  view: PipelineView;
  actions: PipelineActions;
}

// The flow's own settings in its header (user decision 2026-11-09), in the canvas's minimal look (user decision 2026-11-11):
// the pages' pill dropdown (as the Tasks page's filters) with a lightning icon and the trigger's name, picking the sync event
// that starts the flow (Manual = by hand only); the icon is lit while one is set, with an amber dot while other flows share it (each event starts a paid run in each, said on hover); and an Ask | Auto switch,
// whether a person approves each step, for every execution. Saved with the pipeline. New mail opens its small filter (mailbox,
// sender, subject) in the same menu, and the pill then names the sender it waits for (and says when its mailbox was removed). The canvas has no ui-views scope, so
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
  const mailboxes = useMailboxes();
  const mailboxRemoved = trigger === MAIL_TRIGGER && isMailboxRemoved(view.settings.triggerFilter, mailboxes);
  const summary = triggerSummary(view.settings, mailboxRemoved);
  const title = note === null ? `Trigger: ${summary}` : `Trigger: ${summary}. ${note}`;
  const changeFilter = (triggerFilter: MailTriggerFilter) => actions.setSettings(view.id, { triggerFilter });

  return (
    <div className="trigger-menu nodrag ui-views" title={title}>
      <Dropdown trigger={<><TriggerIcon on={trigger !== null} shared={note !== null} />{summary}</>} label={title} pill>
        {(close) => (
          <>
            {TRIGGER_CHOICES.map((choice) => <TriggerItem key={choice ?? "none"} choice={choice} current={trigger} disabled={view.busy} onChoose={(picked) => chooseTrigger(view, actions, picked, close)} />)}
            {trigger === MAIL_TRIGGER && <MailTriggerFilterFields filter={view.settings.triggerFilter} disabled={view.busy} onChange={changeFilter} />}
          </>
        )}
      </Dropdown>
    </div>
  );
}

// New mail keeps the menu open for its filter; any other pick closes it. A filter belongs to New mail only.
function chooseTrigger(view: PipelineView, actions: PipelineActions, choice: FlowTrigger | null, close: () => void): void {
  actions.setSettings(view.id, { trigger: choice, triggerFilter: choice === MAIL_TRIGGER ? view.settings.triggerFilter : null });

  if (choice !== MAIL_TRIGGER) {
    close();
  }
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
