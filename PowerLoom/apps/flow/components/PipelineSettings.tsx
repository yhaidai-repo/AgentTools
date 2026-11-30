"use client";

import { Dropdown, useBrowserTimeZone } from "@powerloom/ui";
import { MAIL_TRIGGER, SCHEDULE_TRIGGER, type FlowSchedule, type FlowTrigger, type MailTriggerFilter } from "@powerloom/db/src/models/FlowTrigger";
import { isMailboxRemoved } from "@/lib/mailFilter";
import { defaultSchedule } from "@powerloom/core/src/schedulePreset";
import { approvalLabel, approvalToggleTitle, NEEDS_PULL_REQUEST_SOURCE, needsPullRequestSource, nextRunNote, sharedTriggerNote, triggerChoicesOf, triggerCronNote, triggerName, triggerSummary, triggerTitle } from "@/lib/flowSettings";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineView } from "@/models/PipelineView";
import { MailTriggerFilterFields } from "./MailTriggerFilterFields";
import { useIntegrations, useMailboxes, useScheduleZone } from "./PipelineContext";
import { ScheduleFields } from "./ScheduleFields";
import { TriggerIcon } from "./TriggerIcon";

interface SettingsProps {
  view: PipelineView;
  actions: PipelineActions;
}

// The flow's own settings in its header (user decision 2026-11-09), in the canvas's minimal look (user decision 2026-11-11):
// the pages' pill dropdown (as the Tasks page's filters) with a lightning icon and the trigger's name, picking the sync event
// that starts the flow (Manual = by hand only); the icon is lit while one is set, with an amber dot while other flows share it (each event starts a paid run in each, said on hover); and an approval chip (user,
// 2026-11-29: one pill, not an Ask | Auto pair; it names the mode the flow is in, 2026-11-30): Ask, a person approves each step, Auto, defaults are taken, for every execution. Saved with the pipeline. New mail opens its small filter (mailbox,
// sender, subject) in the same menu, and the pill then names the sender it waits for (and says when its mailbox was removed). The canvas has no ui-views scope, so
// the trigger's menu carries it: the shared dropdown's look is scoped to it.
export function PipelineSettings({ view, actions }: SettingsProps) {
  return (
    <>
      <TriggerMenu view={view} actions={actions} />
      <AutoToggle view={view} actions={actions} />
    </>
  );
}

function TriggerMenu({ view, actions }: SettingsProps) {
  const trigger = view.settings.trigger;
  const note = sharedTriggerNote(view.sharedTrigger);
  const mailboxes = useMailboxes();
  const mailboxRemoved = trigger === MAIL_TRIGGER && isMailboxRemoved(view.settings.triggerFilter, mailboxes);
  const browserZone = useBrowserTimeZone();
  const scheduleZone = useScheduleZone();
  const summary = triggerSummary(view.settings, mailboxRemoved);
  const cron = triggerCronNote(view.settings);
  const integrations = useIntegrations();
  const named = cron === null ? summary : `${summary} (${cron})`;
  const marked = needsPullRequestSource(trigger, integrations) ? `${named} · ${NEEDS_PULL_REQUEST_SOURCE}` : named;
  const title = triggerTitle(marked, note, view.triggerUnsaved, nextRunNote(view.settings, scheduleZone, browserZone, new Date()));
  const changeFilter = (triggerFilter: MailTriggerFilter) => actions.setSettings(view.id, { triggerFilter });
  const changeSchedule = (schedule: FlowSchedule) => actions.setSettings(view.id, { schedule });

  return (
    <div className={`trigger-menu nodrag ui-views${view.triggerUnsaved ? " unsaved" : ""}`} title={title}>
      <Dropdown trigger={<><TriggerIcon on={trigger !== null} shared={note !== null} /><span className="trigger-text">{summary}</span>{cron !== null && <small className="trigger-cron">{cron}</small>}{view.triggerUnsaved && <small className="trigger-unsaved">unsaved</small>}</>} label={title} pill scrollsInside>
        {(close) => (
          <>
            {triggerChoicesOf(integrations, trigger).map((choice) => <TriggerItem key={choice ?? "none"} choice={choice} current={trigger} isUnavailable={needsPullRequestSource(choice, integrations)} disabled={view.busy} onChoose={(picked) => chooseTrigger(view, actions, picked, close)} />)}
            {trigger === MAIL_TRIGGER && <MailTriggerFilterFields filter={view.settings.triggerFilter} disabled={view.busy} onChange={changeFilter} />}
            {trigger === SCHEDULE_TRIGGER && <ScheduleFields schedule={view.settings.schedule} disabled={view.busy} isUnsaved={view.triggerUnsaved} onChange={changeSchedule} />}
          </>
        )}
      </Dropdown>
    </div>
  );
}

// New mail and Schedule keep the menu open for their settings; any other pick closes it. A filter belongs to New mail only, a schedule
// to Schedule only (every day at 09:00 until it is changed).
function chooseTrigger(view: PipelineView, actions: PipelineActions, choice: FlowTrigger | null, close: () => void): void {
  actions.setSettings(view.id, { trigger: choice, triggerFilter: choice === MAIL_TRIGGER ? view.settings.triggerFilter : null, schedule: choice === SCHEDULE_TRIGGER ? view.settings.schedule ?? defaultSchedule() : null });

  if (choice !== MAIL_TRIGGER && choice !== SCHEDULE_TRIGGER) {
    close();
  }
}

function TriggerItem({ choice, current, isUnavailable, disabled, onChoose }: { choice: FlowTrigger | null; current: FlowTrigger | null; isUnavailable: boolean; disabled: boolean; onChoose(choice: FlowTrigger | null): void }) {
  const isCurrent = choice === current;

  return (
    <button type="button" role="menuitemradio" aria-checked={isCurrent} className={`menu-item${isCurrent ? " current" : ""}`} disabled={disabled} onClick={() => onChoose(choice)}>
      {triggerName(choice)}{isUnavailable && ` · ${NEEDS_PULL_REQUEST_SOURCE}`}
    </button>
  );
}

function AutoToggle({ view, actions }: SettingsProps) {
  const isAuto = view.settings.approval === "auto";

  return (
    <button type="button" className={`auto-toggle nodrag${isAuto ? " on" : ""}`} aria-pressed={isAuto} title={approvalToggleTitle(view.settings.approval)} disabled={view.busy} onClick={() => actions.setSettings(view.id, { approval: isAuto ? "ask" : "auto" })}>
      {approvalLabel(view.settings.approval)}
    </button>
  );
}
