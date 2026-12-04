"use client";

import Link from "next/link";
import { actionLabel } from "@powerloom/core/src/tasks/taskActions";
import type { ApprovalMode } from "@powerloom/core/src/models/ApprovalMode";
import { useActionState, useState, type FormEvent } from "react";
import { missingTaskFields } from "../lib/missingTaskFields";
import { suiteProblem } from "../lib/suiteProblem";
import { suiteStartOf, withoutSuiteBlock } from "../lib/suiteStart";
import type { TaskActionResult } from "../models/TaskActionResult";
import type { TaskFlowChoice } from "../models/TaskFlowChoice";
import type { TaskFormProps } from "../models/TaskFormProps";
import { PbiPicker } from "../pbi/PbiPicker";
import { ApprovalPanel } from "./ApprovalPanel";
import { GuideFields } from "./GuideFields";
import { ModelPanel } from "./ModelPanel";
import { PcCheckoutField } from "./PcCheckoutField";
import { TaskContentFields } from "./TaskContentFields";
import { TaskFlowPanel } from "./TaskFlowPanel";
import { TaskSchedulePanel } from "./TaskSchedulePanel";
import { TestSuiteFields } from "./TestSuiteFields";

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
export function TaskForm({ action: saveTaskAction, values, scheduleZone, types, fixedType, customTypes = [], repos, settingsHref, accept, cancelHref, searchPbi, pcCheckouts = [], suites = [], flow, models, topPanel, text }: TaskFormProps) {
  const [result, action, isSaving] = useActionState<TaskActionResult | null, FormData>(saveTaskAction, null);
  const shown = result?.values ?? values;
  const [type, setType] = useState(fixedType ?? values.type);
  const [pbi, setPbi] = useState(values.pbi);
  const [cron, setCron] = useState(values.cron);
  const [approval, setApproval] = useState<ApprovalMode>(values.approval ?? "ask");
  const [suiteMode, setSuiteMode] = useState(suiteStartOf(values).mode);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const pbiHint = PBI_HINTS[type] ?? (customTypes.includes(type) ? PBI_HINTS.research : undefined);
  const showsSuite = type === "test" && suites.length > 0 && pbi.trim() === "";
  const usesSuite = showsSuite && suiteMode !== "";
  const readsRepos = (WITHOUT_PBI_READ_REPOS.includes(type) || customTypes.includes(type)) && pbi.trim() === "" && !usesSuite;
  const isEditing = values.scheduleId !== null;
  const isScheduled = isEditing || cron.trim() !== "";
  const namesPcCheckout = !isScheduled && type !== "docs";
  const isFixedType = fixedType !== undefined;
  const shownTypes = isFixedType ? [fixedType] : types;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const found = { ...missingTaskFields(new FormData(event.currentTarget)), ...guideProblem(type, event.currentTarget), ...suiteProblem(new FormData(event.currentTarget)) };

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
          values={{ ...shown, description: shownDescription(type, shown.description) }}
          problems={problems}
          text={text}
          repos={readsRepos ? repos : undefined}
          settingsHref={settingsHref}
          accept={isScheduled ? undefined : accept}
          guide={type === "demonstration" ? <GuideFields description={shown.description} raw={shown.guideInputs} /> : showsSuite && <TestSuiteFields choices={suites} initial={suiteStartOf(shown)} problem={problems.suiteFeatures} onModeChange={setSuiteMode} />}
          sideTop={(
            <>
              {topPanel}
              <div className="panel new-pbi-side">
                <span className="field-label">Agent work</span>
                <input type="hidden" name="type" value={type} />
                <div className="pill-switch">
                  {shownTypes.map((name) => <button key={name} type="button" className={name === type ? "on" : undefined} aria-disabled={isFixedType || undefined} onClick={() => setType(name)}>{actionLabel(name)}</button>)}
                </div>
                {pbiHint && <PbiPicker search={searchPbi} name="pbi" label="PBI" hint={pbiHint} initial={values.pbi} initialTitle={values.pbiTitle} onChange={setPbi} />}
                {namesPcCheckout && <PcCheckoutField choices={pcCheckouts} value={shown.pcCheckout ?? ""} />}
              </div>
            </>
          )}
          sideBottom={(
            <>
              {flow ? <TaskFlowPanel flow={flow} /> : <TaskSchedulePanel cron={cron} onCron={setCron} scheduleZone={scheduleZone} isEditing={isEditing} enabled={shown.enabled} />}
              {!isScheduled && !flow && <ApprovalPanel value={approval} onChange={setApproval} />}
              {!isScheduled && models && <ModelPanel picker={models} type={type} value={shown.model ?? ""} />}
            </>
          )}
        />
      </div>
      <div className="form-footer">
        <span className="form-footer-note">{result ? <span className={result.ok ? "text-ok" : "text-error"}>{result.message}{result.link && <> <Link href={result.link.href}>{result.link.label}</Link></>}</span> : footerNote(isScheduled, flow)}</span>
        <Link className="button secondary" href={cancelHref}>Cancel</Link>
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : buttonLabel(isScheduled, flow)}</button>
      </div>
    </form>
  );
}

function footerNote(isScheduled: boolean, flow?: TaskFlowChoice): string {
  if (isScheduled) {
    return "Saves a schedule";
  }

  return flow ? `Creates the task and runs ${flow.name}` : "Creates one task now";
}

function buttonLabel(isScheduled: boolean, flow?: TaskFlowChoice): string {
  if (isScheduled) {
    return "Save schedule";
  }

  return flow ? "Create and run" : "Create";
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

function shownDescription(type: string, description: string): string {
  if (type === "demonstration") {
    return withoutGuideBlock(description);
  }

  return type === "test" ? withoutSuiteBlock(description) : description;
}

function withoutGuideBlock(description: string): string {
  return description.replace(/\x60{3}demonstration\s*\n[\s\S]*?\n\x60{3}/g, "").trim();
}
