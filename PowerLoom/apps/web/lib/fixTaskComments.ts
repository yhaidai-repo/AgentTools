import { gistOf } from "@powerloom/ui";

const FIXABLE = ["open", "answered"];
const LISTED_MAX = 25;

interface FixableComment {
  id: string;
  filePath: string;
  startLine: number;
  status: string;
  bodyMd: string;
}

// The comments `review.createFixTask` takes: open or answered ones. Withdrawn, fixed and outdated ones are left out.
export function fixableComments<T extends { status: string }>(comments: T[]): T[] {
  return comments.filter((comment) => FIXABLE.includes(comment.status));
}

// What the confirm says before the task is made: the branch it works on and every comment that goes in.
export function fixConfirmMessage(comments: FixableComment[], branch: string): string {
  const listed = comments.slice(0, LISTED_MAX).map(commentLine);
  const rest = comments.length - listed.length;
  const intro = `${countText(comments.length)} into one fix task on ${branch}, the branch of the pull request. A very long set is split: the comments that don't fit its size stay open for the next fix task. It commits locally and never pushes; you start it yourself.`;
  const lines = [...listed, ...(rest > 0 ? [`…and ${rest} more`] : [])];

  return `${intro}\n\n${lines.join("\n")}`;
}

function commentLine(comment: FixableComment): string {
  return `${comment.id} · ${comment.filePath} L${comment.startLine} · ${gistOf(comment.bodyMd)}`;
}

function countText(count: number): string {
  return count === 1 ? "1 comment goes" : `${count} comments go`;
}
