import { WORKTREE_SHELL_CONTRACT } from "../implementation/worktreeShellContract";
import { isFinishedWorkItem, workItemNumberOf } from "@powerloom/core";
import type { FixComment } from "./models/FixComment";
import type { FixPlace } from "./models/FixPlace";
import type { FixWorkItem } from "./models/FixWorkItem";

// Each issue, answer, work item description and acceptance criteria is cut at this many characters: the fix task's budget counts them up to it (ReviewFixBudget.TextCap in PowerLoom's
// API, kept in step), so the block of a task is bounded.
export const FIX_TEXT_CAP = 3_000;

// What the first message says the run does: fix the listed comments and linked work items in the worktree of the pull request's branch. Every one
// of the task is listed here, once (the task's note carries only their ids), so write_fix_result can answer every id.
export function fixBlock(place: FixPlace, comments: FixComment[], workItems: FixWorkItem[] = []): string {
  return [
    "<fix-task>",
    `Pull request ${place.prId} "${place.prTitle}": fix the open review comments and linked work items listed below, on its source branch.`,
    `Repo: ${place.workspace.repo.name}`,
    `Branch: ${place.workspace.branch} (the PR's source branch, as it is on the remote); commit locally only, never push.`,
    ...commentSection(place, comments),
    ...workItemSection(place, workItems),
    "There is no plan and no GSD here: read each comment and work item, change the code, build and test as the repo does, and commit locally once the whole task is fixed (one commit for the task, never one per comment or work item, no Co-Authored-By trailer). When the run ends, PowerLoom folds the run's commits into one commit `#<id> <commit_summary>` (the summary you give write_fix_result): don't squash, amend or reset the branch yourself.",
    "Where the person's answer says not to fix a comment, don't: report it not fixed with that reason. A comment or work item you can't fix is reported not fixed with why, never skipped.",
    "Restore before the first build: sandbox_open, then sandbox_restore for this repo; a restore or build failure is a blocker to report (write_result, status blocked, with the exact error), never a reason to leave code unbuilt.",
    "Your working folder is this branch's worktree.",
    WORKTREE_SHELL_CONTRACT,
    "End with write_fix_result (every comment and work item id once: fixed, or not fixed with why), then write_result.",
    "</fix-task>",
  ].join("\n");
}

// The task's comment ids in its order; one the review no longer has is named, to be reported not fixed.
function commentSection(place: FixPlace, comments: FixComment[]): string[] {
  const ids = place.entryIds.filter((id) => workItemNumberOf(id) === null);
  const byId = new Map(comments.map((comment) => [comment.id, comment]));
  const entries = ids.flatMap((id) => {
    const comment = byId.get(id);

    return comment ? entryOf(comment) : [`${id} · no longer in the review: report it not fixed, saying so`, ""];
  });

  return ids.length === 0 ? [] : [`Comments (${ids.length}), each with its place, the issue and the person's answer:`, ...entries];
}

// The task's work item ids in its order; one PowerLoom no longer has is named, to be reported not fixed.
function workItemSection(place: FixPlace, workItems: FixWorkItem[]): string[] {
  const ids = place.entryIds.filter((id) => workItemNumberOf(id) !== null);
  const byNumber = new Map(workItems.map((item) => [item.adoId, item]));
  const entries = ids.flatMap((id) => {
    const item = byNumber.get(workItemNumberOf(id)!);

    return item ? workItemEntryOf(id, item) : [`${id} · no longer in PowerLoom: report it not fixed, saying so`, ""];
  });

  return ids.length === 0 ? [] : [`Work items linked in the pull request's comments (${ids.length}), each with its type, title, description with the repro steps and acceptance criteria:`, ...entries];
}

function workItemEntryOf(id: string, item: FixWorkItem): string[] {
  const closed = isFinishedWorkItem(item) ? " · closed since the task was made: report it not fixed, saying so" : "";

  return [
    `${id} · ${item.type} · ${item.adoState}${closed}`,
    `Title: ${cut(item.title)}`,
    `Description: ${item.descriptionMd ? cut(item.descriptionMd) : "none"}`,
    ...(item.acceptanceCriteriaMd ? [`Acceptance criteria: ${cut(item.acceptanceCriteriaMd)}`] : []),
    "",
  ];
}

function entryOf(comment: FixComment): string[] {
  return [
    `${comment.id} · ${comment.severity} · ${comment.filePath} L${comment.startLine}-${comment.endLine}${statusNote(comment.status)}`,
    `Issue: ${cut(comment.bodyMd)}`,
    `Answer: ${comment.answerMd === null ? "none" : cut(comment.answerMd)}`,
    "",
  ];
}

// A comment the review settled after the task was made is still answered by write_fix_result.
function statusNote(status: string): string {
  return status === "open" || status === "answered" ? "" : ` · ${status} since the task was made: report it not fixed, saying so`;
}

function cut(text: string): string {
  return text.length > FIX_TEXT_CAP ? `${text.slice(0, FIX_TEXT_CAP)}…` : text;
}
