import type { LinkedWorkItem } from "@powerloom/core";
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

// What the confirm says before the task is made: the branch it works on and every comment and linked work item that goes in.
export function fixConfirmMessage(comments: FixableComment[], branch: string, workItems: LinkedWorkItem[] = []): string {
  const all = [...comments.map(commentLine), ...workItems.map(workItemLine)];
  const listed = all.slice(0, LISTED_MAX);
  const rest = all.length - listed.length;
  const intro = `${countText(comments.length, workItems.length)} into one fix task on ${branch}, the branch of the pull request. A very long set is split: what doesn't fit its size stays open for the next fix task. It commits locally and never pushes; you start it yourself.`;
  const lines = [...listed, ...(rest > 0 ? [`…and ${rest} more`] : [])];

  return `${intro}\n\n${lines.join("\n")}`;
}

function commentLine(comment: FixableComment): string {
  return `${comment.id} · ${comment.filePath} L${comment.startLine} · ${gistOf(comment.bodyMd)}`;
}

function workItemLine(item: LinkedWorkItem): string {
  return `${item.id} · ${item.type} · ${item.title}`;
}

function countText(comments: number, workItems: number): string {
  const counted = [countOf(comments, "comment"), countOf(workItems, "linked work item")].filter(Boolean);

  return `${counted.join(" and ")} ${comments + workItems === 1 ? "goes" : "go"}`;
}

function countOf(count: number, name: string): string | null {
  return count === 0 ? null : `${count} ${name}${count === 1 ? "" : "s"}`;
}
