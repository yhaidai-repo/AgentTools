import type { TaskSchedule } from "@powerloom/core";
import type { TaskFormValues } from "@/models/TaskFormValues";

const UTC = "UTC";

// A schedule by task type (user decision 2026-10-14): PowerLoom's TaskParams in `params`, the task's title as its name.
export function taskScheduleValues(schedule: TaskSchedule, pbiTitle = ""): TaskFormValues {
  const params = schedule.params as { description?: string; pbiId?: number | null; repos?: string[] };

  return {
    type: schedule.taskType ?? "",
    title: schedule.name,
    description: params.description ?? "",
    pbi: params.pbiId ? String(params.pbiId) : "",
    pbiTitle,
    repos: params.repos ?? [],
    scheduleId: schedule.id,
    cron: schedule.cron,
    timeZone: schedule.timeZone ?? UTC,
    enabled: schedule.enabled,
  };
}
