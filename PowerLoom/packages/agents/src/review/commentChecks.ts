import { readFile } from "node:fs/promises";
import type { reviewComment } from "@powerloom/db";
import { resolveInside } from "@agenttools/runtime";
import type { DiffFile } from "./models/DiffFile";
import type { ReviewRun } from "./models/ReviewRun";
import { overlaps } from "./prDiff";

type CommentRow = typeof reviewComment.$inferSelect;

const SNIPPET_CONTEXT = 3;
const MAX_COMMENT_LINES = 40;

export function describe(file: DiffFile): string {
  const renamed = file.oldPath ? ` (renamed from ${file.oldPath})` : "";

  return `${file.path}${renamed} [${file.status}] +${file.added} −${file.removed}`;
}

export function changedFile(run: ReviewRun, path: string): DiffFile | undefined {
  return [...run.scope.reviewed, ...run.scope.skipped.map((entry) => entry.file)].find((file) => file.path === path);
}

export async function commentProblem(run: ReviewRun, path: string, startLine: number, endLine: number): Promise<string | null> {
  const file = changedFile(run, path);

  if (!file || file.status === "deleted" || file.status === "binary") {
    return `${path} isn't a changed text file in the PR's commit; comment on a file get_pr_diff lists.`;
  }

  if (endLine < startLine || endLine - startLine >= MAX_COMMENT_LINES) {
    return `Lines ${startLine}-${endLine}: end must be ≥ start and the range at most ${MAX_COMMENT_LINES} lines.`;
  }

  const lineCount = (await readLines(run, path)).length;

  if (endLine > lineCount) {
    return `${path} has ${lineCount} lines in the PR's commit.`;
  }

  return duplicateOf(run, path, startLine, endLine);
}

// One comment per issue: an earlier comment still standing, or one added this run, on the same lines.
function duplicateOf(run: ReviewRun, path: string, startLine: number, endLine: number): string | null {
  const earlier = (run.context?.earlierComments ?? []).filter((comment) => isStanding(run, comment) && comment.filePath === path && overlaps([[comment.startLine, comment.endLine]], startLine, endLine));
  const added = run.draft.comments.findIndex((comment) => comment.path === path && overlaps([[comment.startLine, comment.endLine]], startLine, endLine));

  if (earlier.length > 0) {
    return `${earlier.map((comment) => comment.id).join(", ")} already covers these lines: use update_comment (refine) instead, or comment on other lines.`;
  }

  return added >= 0 ? `Comment ${added + 1} of this run already covers these lines; one comment per issue.` : null;
}

function isStanding(run: ReviewRun, comment: CommentRow): boolean {
  return !run.outdatedIds.includes(comment.id) && comment.status !== "fixed" && run.draft.updates.every((update) => update.id !== comment.id || update.action !== "withdraw");
}

export async function readSnippet(run: ReviewRun, path: string, startLine: number, endLine: number): Promise<{ snippet: string; snippetStartLine: number }> {
  const lines = await readLines(run, path);
  const from = Math.max(1, startLine - SNIPPET_CONTEXT);
  const to = Math.min(lines.length, endLine + SNIPPET_CONTEXT);

  return { snippet: lines.slice(from - 1, to).join("\n"), snippetStartLine: from };
}

export async function readLines(run: ReviewRun, path: string): Promise<string[]> {
  const text = await readFile(resolveInside(run.checkout!.path, path), "utf8");

  return text.split(/\r?\n/);
}
