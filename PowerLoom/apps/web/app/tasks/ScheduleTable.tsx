import type { TaskSchedule } from "@powerloom/core";
import { NextRuns, ScheduleWords } from "@powerloom/ui";
import Link from "next/link";
import { Panel } from "@/components/Panel";
import { StatusRow } from "@/components/StatusRow";
import { TimeAgo } from "@/components/TimeAgo";
import { tickResultText } from "@/lib/scheduleTickText";
import { ScheduleActions } from "./ScheduleActions";

// The task schedules (user decision 2026-10-03): each tick creates its task unless the last one still waits. Below
// the task list (user decision 2026-10-18), the schedule as the form and Flow say it and the last tick as "2d ago".
export function ScheduleTable({ schedules, zone }: { schedules: TaskSchedule[]; zone: string }) {
  if (schedules.length === 0) {
    return <Panel><p className="empty">No scheduled tasks. New task with a schedule (cron) adds one.</p></Panel>;
  }

  return (
    <Panel>
      <div className="item-rows">
        {schedules.map((schedule) => (
          <div key={schedule.id} className="item-row schedule-row">
            <span className={schedule.enabled ? "dot ok" : "dot"} />
            <Link href={`/tasks/schedules/${schedule.id}`} className="schedule-name">{schedule.name}</Link>
            <span className="item-title" title={schedule.cron}>
              {schedule.taskType ? null : `${schedule.agentId} · `}<ScheduleWords cron={schedule.cron} />{schedule.enabled ? "" : " · off"}
              {schedule.enabled && <NextRuns cron={schedule.cron} timeZone={zone} />}
              <span className="file-meta" title={paramsText(schedule.params)}>{paramsText(schedule.params)}</span>
            </span>
            <span className="item-state" title={lastRunTitle(schedule.lastRunAt, schedule.lastResult)}>{schedule.lastRunAt ? <>Last run <TimeAgo date={schedule.lastRunAt} />{tickText(schedule.lastResult)}</> : "Not run yet"}</span>
            <ScheduleActions id={schedule.id} name={schedule.name} />
          </div>
        ))}
      </div>
    </Panel>
  );
}

// " · waiting for VR-006": what the last tick did, after its time.
function tickText(result: string | null): string {
  const text = tickResultText(result);

  return text === "" ? "" : ` · ${text}`;
}

// The cell's full text, for when it is cut short.
function lastRunTitle(lastRunAt: Date | null, result: string | null): string {
  return lastRunAt ? `Last run${tickText(result)}` : "Not run yet";
}

// The task's description (first line, whole: the cell ends it in an ellipsis and shows all of it as its title) and what it works on.
function paramsText(params: Record<string, unknown>): string {
  const description = typeof params.description === "string" ? params.description.split(/\r?\n/)[0] : "–";
  const target = params.pbiId ? ` · PBI-${params.pbiId}` : "";
  const repos = Array.isArray(params.repos) && params.repos.length > 0 ? ` · repos: ${params.repos.join(", ")}` : "";

  return `${description}${target}${repos}`;
}
