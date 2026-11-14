import { WORKTREE_SHELL_CONTRACT } from "../implementation/worktreeShellContract";
import type { FixPlace } from "./models/FixPlace";

// What the first message says the run does: fix the listed comments in the worktree of the pull request's branch.
export function fixBlock(place: FixPlace): string {
  return [
    "<fix-task>",
    `Pull request ${place.prId} "${place.prTitle}": fix the open review comments listed in the task, on its source branch.`,
    `Repo: ${place.workspace.repo.name}`,
    `Branch: ${place.workspace.branch} (the PR's source branch, as it is on the remote); commit locally only, never push.`,
    `Comments (${place.commentIds.length}): ${place.commentIds.join(", ")}`,
    "There is no plan and no GSD here: read each comment, change the code, build and test as the repo does, and commit locally (one commit per comment or per related group, a clear message naming the comment ids).",
    "Where the person's answer says not to fix a comment, don't: report it not fixed with that reason. A comment you can't fix is reported not fixed with why, never skipped.",
    "Restore before the first build: sandbox_open, then sandbox_restore for this repo; a restore or build failure is a blocker to report (write_result, status blocked, with the exact error), never a reason to leave code unbuilt.",
    "Your working folder is this branch's worktree.",
    WORKTREE_SHELL_CONTRACT,
    "End with write_fix_result (every comment id once: fixed, or not fixed with why), then write_result.",
    "</fix-task>",
  ].join("\n");
}
