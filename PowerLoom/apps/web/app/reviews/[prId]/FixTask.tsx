import { isPaused } from "@agenttools/config";
import { loadOpenFixTask, type OpenFixTask } from "@powerloom/core";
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

// The batch fix (user decision 2026-11-14): one button while the review has comments to fix, and once its task exists the
// task in its place, with a Start button. Fix tasks are never started by a schedule; Start runs this task only.
export async function FixTask({ detail, vault }: { detail: ReviewDetail; vault: string }) {
  const task = await loadOpenFixTask(getDb(), vault, detail.pr.id);

  if (task) {
    return <OpenTask task={task} prId={detail.pr.id} />;
  }

  const comments = fixableComments(detail.allComments);

  if (comments.length === 0) {
    return null;
  }

  return <div className="fix-task"><FixAllButton prId={detail.pr.id} count={comments.length} message={fixConfirmMessage(comments, branchName(detail.pr.sourceRef))} /></div>;
}

async function OpenTask({ task, prId }: { task: OpenFixTask; prId: number }) {
  const config = getAgentConfig();
  const agent = fixAgentOf(await config.list());
  const isHeld = isPaused(await config.getGlobal()) || !agent?.enabled;

  return (
    <div className="fix-task">
      <AutoRefresh active={task.status === "in-progress"} intervalMs={GRID_REFRESH_MS} />
      <span>Fix task <Link href={itemPath(task)}>{task.id}</Link> <span className={`comment-status status-${task.status}`}>{task.status}</span></span>
      {task.status === "open" && agent && <StartFixTaskButton prId={prId} taskId={task.id} disabled={isHeld} />}
      {task.status === "open" && !agent && <small className="hint">No agent takes fix tasks; give the Fix type to one in its Config.</small>}
    </div>
  );
}
