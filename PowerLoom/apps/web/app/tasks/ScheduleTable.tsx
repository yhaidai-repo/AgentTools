import type { TaskSchedule } from "@powerloom/core";
import { NextRuns, ScheduleWords } from "@powerloom/ui";
import Link from "next/link";
import { Panel } from "@/components/Panel";
import { StatusRow } from "@/components/StatusRow";
import { TimeAgo } from "@/components/TimeAgo";
import { ScheduleActions } from "./ScheduleActions";

// The task schedules (user decision 2026-10-03): each tick creates its task unless the last one still waits. Below
// the task list (user decision 2026-10-18), the schedule as the form and Flow say it and the last tick as "2d ago".
export function ScheduleTable({ schedules }: { schedules: TaskSchedule[] }) {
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
              {schedule.taskType ? null : `${schedule.agentId} · `}<ScheduleWords cron={schedule.cron} timeZone={schedule.timeZone} />{schedule.enabled ? "" : " · off"}
              {schedule.enabled && <NextRuns cron={schedule.cron} timeZone={schedule.timeZone} />}
              <span className="file-meta">{paramsText(schedule.params)}</span>
            </span>
            <span className="item-state">{schedule.lastRunAt ? <>last tick <TimeAgo date={schedule.lastRunAt} />{schedule.lastResult ? `: ${schedule.lastResult}` : ""}</> : "no tick yet"}</span>
            <ScheduleActions id={schedule.id} name={schedule.name} />
          </div>
        ))}
      </div>
    </Panel>
  );
}

// The task's description (first line) and what it works on.
function paramsText(params: Record<string, unknown>): string {
  const description = typeof params.description === "string" ? params.description.split(/\r?\n/)[0].slice(0, 80) : "–";
  const target = params.pbiId ? ` · PBI-${params.pbiId}` : "";
  const repos = Array.isArray(params.repos) && params.repos.length > 0 ? ` · repos: ${params.repos.join(", ")}` : "";

  return `${description}${target}${repos}`;
}
