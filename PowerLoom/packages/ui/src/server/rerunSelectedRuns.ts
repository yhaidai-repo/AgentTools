import { loadRunTaskKeys, type Outcome } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { ActionResult } from "../models/ActionResult";
import type { RerunTask } from "../models/RerunTask";

// "Continue selected" on the runs list, for every app (KI-025): each ticked run's task reopens once (several runs can share
// a task); the dispatcher starts them on their agents' next schedule or "Run now". The app passes its own command runner.
export async function rerunSelectedRuns(db: PowerLoomDb, form: FormData, vault: string, rerunTask: RerunTask): Promise<ActionResult> {
  const ids = [...new Set(form.getAll("taskId").map(String))];

  if (ids.length === 0) {
    return { ok: false, message: "Select at least one run." };
  }

  const tasks = await loadRunTaskKeys(db, ids, vault);
  const outcomes = await Promise.all(tasks.map((task) => rerunTask(task.pbiId, task.id)));

  return rerunSummary(outcomes);
}

function rerunSummary(outcomes: Outcome<unknown>[]): ActionResult {
  const reopened = outcomes.filter((outcome) => outcome.ok).length;
  const problems = outcomes.flatMap((outcome) => (outcome.ok ? [] : [outcome.error]));
  const summary = `${reopened} task(s) open again: they run on their agents' next schedule or "Run now".`;

  return problems.length > 0 ? { ok: false, message: `${summary} Not reopened: ${problems.join(" ")}` } : { ok: true, message: summary };
}
