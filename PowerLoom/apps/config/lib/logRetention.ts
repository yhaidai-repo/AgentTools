import type { OperationsView } from "@powerloom/core";
import { CLEANUP_AREAS } from "@powerloom/ui";
import type { LogRetentionDays, LogRetentionField } from "@powerloom/ui";

// The cleanup card's rows hold the PowerLoom-wide log keep periods: each one is shown on exactly one row.
const LOG_FIELDS: LogRetentionField[] = CLEANUP_AREAS.flatMap((area) => area.logPeriods ?? []).map((period) => period.field);

// What applies now: the saved value, else the .env default.
export function logRetentionDaysOf(view: OperationsView): LogRetentionDays {
  return Object.fromEntries(LOG_FIELDS.map((field) => [field, view.effective[field]])) as LogRetentionDays;
}

// Only the periods the form changed: one left as it was must not be saved, or it would no longer follow the .env default.
export function changedLogRetention(form: FormData, view: OperationsView): Partial<LogRetentionDays> {
  const changed = LOG_FIELDS.filter((field) => isChanged(form, field, view));

  return Object.fromEntries(changed.map((field) => [field, Number(form.get(field))]));
}

function isChanged(form: FormData, field: LogRetentionField, view: OperationsView): boolean {
  const posted = form.get(field);

  return posted !== null && Number(posted) !== view.effective[field];
}
