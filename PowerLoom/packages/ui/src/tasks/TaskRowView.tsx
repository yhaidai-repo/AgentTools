import type { TaskRow } from "@powerloom/core/src/models/TaskRow";
import { activityTimeOf } from "@powerloom/core/src/tasks/taskActivityTime";
import { isSelectableTask } from "@powerloom/core/src/tasks/taskListActions";
import { isHumanWork, taskBucket } from "@powerloom/core/src/tasks/taskLooks";
import Link from "next/link";
import { LocalText } from "../components/LocalText";
import { TimeAgo } from "../components/TimeAgo";
import { FlowTag, TaskKindTag, TaskStatePill } from "../components/TaskTags";
import type { TaskHrefs } from "../models/TaskHrefs";
import { TaskRuns } from "./TaskRuns";
import { HrefLink } from "../components/HrefLink";

export function TaskRowView({ row, hrefs }: { row: TaskRow; hrefs: TaskHrefs }) {
  const bucket = taskBucket(row);
  const classes = [isHumanWork(row) ? "human" : "", bucket === "you" ? "waiting" : "", bucket === "done" || bucket === "cancelled" ? "settled" : ""].filter(Boolean).join(" ");

  return (
    <tr className={classes || undefined}>
      <td className="col-select">{isSelectableTask(row) && <input type="checkbox" name="taskId" value={row.id} aria-label={`Select ${row.id}`} />}</td>
      <td className="col-id"><Link href={hrefs.task(row)} className="id">{row.id}</Link></td>
      <td className="title">
        <Link href={hrefs.task(row)} className="row-title" title={row.title}>{row.title}</Link>
        <div className="row-facts">
          <TaskKindTag kind={row.kind} />
          <FlowTag item={row} executionHref={hrefs.execution} />
          {isHumanWork(row) && <span className="for-who">{bucket === "you" ? "for you" : "yours"}</span>}
          {row.pbiId === null ? <span>no PBI</span> : <HrefLink href={hrefs.pbi(row.pbiId)}>PBI-{row.pbiId}</HrefLink>}
          {row.parentId && <span>from {row.parentId}</span>}
          <TaskRuns runs={row.runs} hrefs={hrefs} />
          {bucket === "held" && <span className="text-warn">held: <LocalText text={[...new Set(row.heldBy)].join("; ")} /></span>}
        </div>
      </td>
      <td className="col-state"><TaskStatePill task={row} /></td>
      <td className="col-updated num"><TimeAgo date={activityTimeOf(row)} /></td>
    </tr>
  );
}
