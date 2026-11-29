import { saveScheduleAction } from "../actions/saveScheduleAction";
import type { Action } from "../models/Action";
import type { Outcome } from "../models/Outcome";
import type { SavedSchedule } from "../models/SavedSchedule";
import { formText } from "./formFields";
import { newTaskFromForm } from "./newTaskForm";

type RunAction = <I, O>(action: Action<I, O>, input: unknown) => Promise<Outcome<O>>;

/** The New task form saves a schedule, not a task, once it carries a cron or the id of the schedule it edits. */
export function isScheduleForm(form: FormData): boolean {
  return formText(form, "scheduleId") !== null || formText(form, "cron") !== null;
}

// A schedule keeps its vault; a new one belongs to the vault given. `run` is the app's own action runner (runWebAction,
// runFlowAction), so Management's and Flow's New task save it the same way.
export function saveScheduleFromForm(run: RunAction, vault: string, form: FormData): Promise<Outcome<SavedSchedule>> {
  const task = newTaskFromForm(form);
  const id = formText(form, "scheduleId");

  return run(saveScheduleAction, {
    id: id === null ? null : Number(id),
    vault,
    name: task.title,
    cron: formText(form, "cron") ?? "",
    timeZone: formText(form, "timeZone"),
    enabled: form.get("enabled") === "on",
    type: task.type,
    description: task.description,
    pbi: task.pbi,
    repos: task.repos,
    demonstration: task.demonstration,
  });
}
