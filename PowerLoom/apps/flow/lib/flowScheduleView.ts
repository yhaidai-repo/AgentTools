import type { TaskSchedule } from "@powerloom/core/src/models/TaskSchedule";

/** A schedule of a flow as the trigger panel shows and edits it. The PBI and repos are kept as they are when it is saved. */
export interface FlowScheduleView {
  id: number;
  name: string;
  cron: string;
  enabled: boolean;
  description: string;
  acceptanceCriteria: string;
  pbi: string | null;
  repos: string[];
  lastRunAt: string | null;
  lastResult: string | null;
}

// The task a tick makes is in `params` (PowerLoom's TaskParams); the schedule's name is the task's title.
export function flowScheduleViewOf(schedule: TaskSchedule): FlowScheduleView {
  const params = schedule.params as { description?: string; acceptanceCriteria?: string; pbiId?: number | null; repos?: string[] | null };

  return {
    id: schedule.id,
    name: schedule.name,
    cron: schedule.cron,
    enabled: schedule.enabled,
    description: params.description ?? "",
    acceptanceCriteria: params.acceptanceCriteria ?? "",
    pbi: params.pbiId ? String(params.pbiId) : null,
    repos: params.repos ?? [],
    lastRunAt: schedule.lastRunAt?.toISOString() ?? null,
    lastResult: schedule.lastResult,
  };
}

/** The id of the execution a tick or "Create now" started ("FX-004 started"), to link it; null when none started. */
export function startedExecutionOf(result: string): string | null {
  return /^(FX-\d+) started$/.exec(result)?.[1] ?? null;
}
