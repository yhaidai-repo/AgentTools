import { saveScheduleFromForm, submittedTaskValues } from "@powerloom/core";
import type { TaskActionResult } from "@powerloom/ui";
import { runFlowAction } from "./actionContext";
import { requireVault } from "./currentVault";

/** The New task form's Schedule: the same schedule Management saves; the form stays, saying it was saved. */
export async function saveFlowSchedule(form: FormData): Promise<TaskActionResult> {
  const saved = await saveScheduleFromForm(runFlowAction, await requireVault(), form);
  const values = submittedTaskValues(form);

  return saved.ok
    ? { ok: true, message: `Schedule ${saved.value.name} saved (${saved.value.cron}).`, values }
    : { ok: false, message: saved.error, values };
}
