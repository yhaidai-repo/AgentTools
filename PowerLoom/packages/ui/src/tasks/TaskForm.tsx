"use client";

import Link from "next/link";
import { actionLabel } from "@powerloom/core/src/tasks/taskActions";
import type { ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";
import { useActionState, useState, type FormEvent } from "react";
import { CronField } from "../components/CronField";
import { Field } from "../components/Field";
import { missingTaskFields } from "../lib/missingTaskFields";
import type { TaskActionResult } from "../models/TaskActionResult";
import type { TaskFormProps } from "../models/TaskFormProps";
import { ApprovalPanel } from "./ApprovalPanel";
import { GuideFields } from "./GuideFields";
import { ModelPanel } from "./ModelPanel";
import { TaskContentFields } from "./TaskContentFields";

const PBI_HINTS: Record<string, string> = {
  refinement: "optional; without one, the agent reads the repositories",
  planning: "optional; without one, the agent plans for the task and reads the repositories",
  research: "optional; without one, the agent reads the repositories",
  test: "optional; a PBI or bug id, else the agent tests the task and reads the repositories",
  implement: "required; a PBI whose plan a person reviewed",
  demonstration: "optional; the PBI the guide shows",
};

const WITHOUT_PBI_READ_REPOS = ["research", "refinement", "planning", "test"];

// A task for any agent that takes its type (user decision 2026-10-14): what to do, when it is done, and what it works
// on. Refinement, planning, research and test may have a PBI; docs names no note, the tech-writer finds the notes
// (user decision 2026-10-15); the vault review works on the vault (user decision 2026-10-18). With a cron the form saves
// a schedule that creates this task on each tick instead. A refused save shows what was typed again: React resets a form
// after its action, to the defaults rendered then. Laid out like New PBI (user decision 2026-10-18): what the task says
// on the left, its type, PBI, repos and schedule on the right, Create in a bar that stays on screen; an empty field is
// told inline.
// `customTypes`: the types agents made in the UI brought (user decision 2026-10-24); like research, they read repos when
// the task has no PBI. `accept`: the file types a new task takes (user decision 2026-11-06); a schedule takes none.
// Shared by Management's and Flow's New task pages (user decision 2026-11-09): Flow fixes the type to its first agent's.
export function TaskForm({ action: saveTaskAction, values, types, fixedType, customTypes = [], repos, settingsHref, accept, cancelHref, showSchedule, scheduleNote, submitLabel = "Create", showApproval = true, models, topPanel, text }: TaskFormProps) {
  const [result, action, isSaving] = useActionState<TaskActionResult | null, FormData>(saveTaskAction, null);
  const shown = result?.values ?? values;
  const [type, setType] = useState(fixedType ?? values.type);
  const [pbi, setPbi] = useState(values.pbi);
  const [cron, setCron] = useState(values.cron);
  const [approval, setApproval] = useState<ApprovalMode>(values.approval ?? "ask");
  const [problems, setProblems] = useState<Record<string, string>>({});
  const pbiHint = PBI_HINTS[type] ?? (customTypes.includes(type) ? PBI_HINTS.research : undefined);
  const readsRepos = (WITHOUT_PBI_READ_REPOS.includes(type) || customTypes.includes(type)) && pbi.trim() === "";
  const isEditing = values.scheduleId !== null;
  const isScheduled = isEditing || cron.trim() !== "";
  const namesPcCheckout = !isScheduled && type !== "docs";
  const isFixedType = fixedType !== undefined;
  const shownTypes = isFixedType ? [fixedType] : types;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const found = { ...missingTaskFields(new FormData(event.currentTarget)), ...guideProblem(type, event.currentTarget) };

    setProblems(found);

    if (Object.keys(found).length > 0) {
      event.preventDefault();
    }
  }

  return (
    <form action={action} onSubmit={onSubmit} noValidate className="new-pbi">
      {isEditing && <input type="hidden" name="scheduleId" value={values.scheduleId!} />}
      <div className="new-pbi-columns">
        <TaskContentFields
          values={{ ...shown, description: type === "demonstration" ? withoutGuideBlock(shown.description) : shown.description }}
          problems={problems}
          text={text}
          repos={readsRepos ? repos : undefined}
          settingsHref={settingsHref}
          accept={isScheduled ? undefined : accept}
          guide={type === "demonstration" && <GuideFields description={shown.description} raw={shown.guideInputs} />}
          sideTop={(
            <>
              {topPanel}
              <div className="panel new-pbi-side">
                <span className="field-label">Type</span>
                <input type="hidden" name="type" value={type} />
                <div className="pill-switch">
                  {shownTypes.map((name) => <button key={name} type="button" className={name === type ? "on" : undefined} aria-disabled={isFixedType || undefined} onClick={() => setType(name)}>{actionLabel(name)}</button>)}
                </div>
                {pbiHint && <Field label="PBI" hint={pbiHint}><input name="pbi" value={pbi} onChange={(event) => setPbi(event.target.value)} placeholder="id or Azure DevOps link" /></Field>}
                {namesPcCheckout && <Field label="PC checkout (optional)" hint="a checkout under the repos folder; Better Review and Autotest read it read-only"><input name="pcCheckout" defaultValue={shown.pcCheckout ?? ""} placeholder="D:\Projects\Repo\.claude\worktrees\branch" /></Field>}
              </div>
            </>
          )}
          sideBottom={(
            <>
              {showSchedule && (
                <div className="panel new-pbi-side">
                  <CronField label="Schedule" value={cron} onChange={setCron} required={false} placeholder="0 7 * * 1" hint={isEditing ? "cron required; creates this task on each tick" : "cron, optional: creates this task on each tick, none while the last one still waits; empty = one task now"} />
                  {isScheduled && <label className="inline"><input type="checkbox" name="enabled" defaultChecked={shown.enabled} />Enabled (off = only &quot;Run now&quot;)</label>}
                </div>
              )}
              {!showSchedule && scheduleNote && <p className="panel new-pbi-side"><Link href={scheduleNote.href}>{scheduleNote.text}</Link></p>}
              {!isScheduled && showApproval && <ApprovalPanel value={approval} onChange={setApproval} />}
              {!isScheduled && models && <ModelPanel picker={models} type={type} value={shown.model ?? ""} />}
            </>
          )}
        />
      </div>
      <div className="form-footer">
        <span className="form-footer-note">{result ? <span className={result.ok ? "text-ok" : "text-error"}>{result.message}{result.link && <> <Link href={result.link.href}>{result.link.label}</Link></>}</span> : isScheduled ? "Saves a schedule" : "Creates one task now"}</span>
        <Link className="button secondary" href={cancelHref}>Cancel</Link>
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : isScheduled ? "Save schedule" : submitLabel}</button>
      </div>
    </form>
  );
}

// A demonstration's guide inputs are all required: the first empty one is pointed at.
function guideProblem(type: string, form: HTMLFormElement): Record<string, string> {
  const empty = type === "demonstration" ? emptyGuideField(form) : undefined;

  if (!empty) {
    return {};
  }

  empty.reportValidity();

  return { [empty.name]: "Complete the guide inputs." };
}

function emptyGuideField(form: HTMLFormElement): HTMLInputElement | HTMLTextAreaElement | undefined {
  return Array.from(form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("fieldset [required]")).find((field) => !field.value.trim());
}

function withoutGuideBlock(description: string): string {
  return description.replace(/\x60{3}demonstration\s*\n[\s\S]*?\n\x60{3}/g, "").trim();
}
