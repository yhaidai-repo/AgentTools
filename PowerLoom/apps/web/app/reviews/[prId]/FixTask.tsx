import { isPaused } from "@agenttools/config";
import { loadOpenFixTasks, type OpenFixTask } from "@powerloom/core";
import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { getAgentConfig } from "@/lib/agentConfig";
import { getDb } from "@/lib/db";
import { fixAgentOf } from "@/lib/fixAgent";
import { fixConfirmMessage, fixableComments } from "@/lib/fixTaskComments";
import { GRID_REFRESH_MS } from "@/lib/gridRefresh";
import { itemPath } from "@/lib/items";
import { branchName } from "@/lib/reviewLooks";
import type { ReviewDetail } from "@/models/ReviewDetail";
import { FixAllButton } from "./FixAllButton";
import { StartFixTaskButton } from "./StartFixTaskButton";

// The batch fix (user decision 2026-11-14): one button while the review has comments or linked work items to fix, and once its task exists the
// task in its place, with a Start button. Fix tasks are never started by a schedule; Start runs this task only.
export async function FixTask({ detail, vault }: { detail: ReviewDetail; vault: string }) {
  const tasks = await loadOpenFixTasks(getDb(), vault, detail.pr.id);

  if (tasks.length > 0) {
    return <OpenTasks tasks={tasks} detail={detail} />;
  }

  const comments = fixableComments(detail.allComments);
  const workItems = detail.linkedWorkItems.filter((item) => !item.heldBy);
  const count = comments.length + workItems.length;

  if (count === 0) {
    return null;
  }

  return <div className="fix-task"><FixAllButton prId={detail.pr.id} count={count} message={fixConfirmMessage(comments, branchName(detail.pr.sourceRef), workItems)} /></div>;
}

async function OpenTasks({ tasks, detail }: { tasks: OpenFixTask[]; detail: ReviewDetail }) {
  const config = getAgentConfig();
  const agent = fixAgentOf(await config.list());
  const isHeld = isPaused(await config.getGlobal()) || !agent?.enabled;
  const inTasks = new Set(tasks.flatMap((task) => task.entryIds));
  const waitingComments = fixableComments(detail.allComments).filter((comment) => !inTasks.has(comment.id));
  const waiting = waitingComments.length + detail.linkedWorkItems.filter((item) => !item.heldBy).length;

  return (
    <div className="fix-task">
      <AutoRefresh active={tasks.some((task) => task.status === "in-progress")} intervalMs={GRID_REFRESH_MS} />
      {tasks.map((task) => <TaskLine key={task.id} task={task} prId={detail.pr.id} agent={agent} isHeld={isHeld} />)}
      {waiting > 0 && <small className="hint">{waiting} open comment{waiting === 1 ? " or work item is" : "s or work items are"} in no fix task; the next Fix all / review_createFixTask call takes {waiting === 1 ? "it" : "them"}.</small>}
    </div>
  );
}

function TaskLine({ task, prId, agent, isHeld }: { task: OpenFixTask; prId: number; agent: { id: string } | null; isHeld: boolean }) {
  return (
    <>
      <span>Fix task <Link href={itemPath(task)}>{task.id}</Link> <span className={`comment-status status-${task.status}`}>{task.status}</span></span>
      {task.status === "open" && agent && <StartFixTaskButton prId={prId} taskId={task.id} disabled={isHeld} />}
      {task.status === "open" && !agent && <small className="hint">No agent takes fix tasks; give the Fix type to one in its Config.</small>}
    </>
  );
}
