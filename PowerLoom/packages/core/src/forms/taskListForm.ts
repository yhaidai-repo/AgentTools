import { localItem } from "@powerloom/db";
import { getTableColumns, inArray } from "drizzle-orm";
import { closeItemAction } from "../actions/closeItemAction";
import { inFinishedExecution } from "../inFinishedExecution";
import { rerunTaskAction } from "../actions/rerunTaskAction";
import { runAction } from "../actions/runAction";
import type { ActionMessage } from "../models/ActionMessage";
import type { RerunCandidate } from "../models/RerunCandidate";
import type { ActionContext } from "../models/ActionContext";
import type { TaskListAction } from "../models/TaskListAction";
import { ACTION_WORDS, taskListActionOf, taskListRefusal } from "../tasks/taskListActions";

// The Tasks list's selection bar (user requests 2026-10-22, 2026-10-25): Cancel closes each selected task that still
// waits, so no agent takes it again; Re-run and Start over reopen each finished or failed agent task, as its own page's
// buttons do. A task that started or ended meanwhile is reported, not changed.
export async function actOnSelectedTasksFromForm(context: ActionContext, form: FormData): Promise<ActionMessage> {
  const ids = [...new Set(form.getAll("taskId").map(String))];
  const action = taskListActionOf(form.get("action"));

  if (ids.length === 0 || action === null) {
    return { ok: false, message: "Select at least one task." };
  }

  const tasks = await context.db.select({ ...getTableColumns(localItem), inFinishedExecution: inFinishedExecution() }).from(localItem).where(inArray(localItem.id, ids));
  const outcomes = await Promise.all(tasks.map((task) => actOnOne(context, task, action)));
  const done = outcomes.filter((outcome) => outcome === null).length;
  const problems = outcomes.filter((outcome): outcome is string => outcome !== null);
  const words = ACTION_WORDS[action];
  const summary = `${done} task(s) ${words.done}.`;

  return problems.length > 0 ? { ok: false, message: `${summary} ${words.notDone}: ${problems.join(" ")}` } : { ok: true, message: summary };
}

// null when done, else why not.
async function actOnOne(context: ActionContext, task: RerunCandidate, action: TaskListAction): Promise<string | null> {
  const refusal = taskListRefusal(task, action);

  if (refusal) {
    return refusal;
  }

  const changed = action === "cancel"
    ? await runAction(closeItemAction, context, { adoId: task.pbiId, itemId: task.id, decision: "cancel" })
    : await runAction(rerunTaskAction, context, { adoId: task.pbiId, itemId: task.id, startOver: action === "start-over" });

  return changed.ok ? null : `${task.id}: ${changed.error}`;
}
