import { toMarkdownTable } from "./markdownTable";
import type { SqlExecution } from "./models/SqlExecution";
import type { SqlRows } from "./models/SqlRows";
import type { SqlRowsText } from "./models/SqlRowsText";

// As for a query's answer: one wide result can't fill the reader's context.
const MAX_ANSWER_CHARS = 60_000;
const MAX_LISTED_COUNTS = 100;

// A script's outcome as the agent reads it. `rows` is the rows affected in all, which the data access log keeps.
export function sqlExecutionText(execution: SqlExecution): SqlRowsText {
  const text = [headline(execution), countsLine(execution.rowsAffected), messagesBlock(execution.messages), ...resultSetBlocks(execution)].filter(Boolean).join("\n\n");
  const cut = text.length > MAX_ANSWER_CHARS ? `\n\n[cut at ${MAX_ANSWER_CHARS} of ${text.length} characters: select fewer columns or rows]` : "";

  return { text: `${text.slice(0, MAX_ANSWER_CHARS)}${cut}`, rows: totalOf(execution.rowsAffected), truncated: cut.length > 0 || execution.resultSets.some((set) => set.truncated) };
}

function headline(execution: SqlExecution): string {
  const batches = `${execution.batches} batch(es)`;

  return execution.dryRun
    ? `Dry run: ${batches} ran and were rolled back, so nothing changed. What the script would do:`
    : `Committed: ${batches} ran in one transaction and the changes are saved.`;
}

function countsLine(counts: number[]): string {
  if (counts.length === 0) {
    return "No statement reported a row count.";
  }

  const shown = counts.slice(0, MAX_LISTED_COUNTS).join(", ");
  const more = counts.length > MAX_LISTED_COUNTS ? `, … (${counts.length - MAX_LISTED_COUNTS} more)` : "";

  return `Rows affected per statement (${counts.length}, in order): ${shown}${more}. In all: ${totalOf(counts)}.`;
}

function totalOf(counts: number[]): number {
  return counts.reduce((total, count) => total + count, 0);
}

function messagesBlock(messages: string[]): string {
  return messages.length === 0 ? "" : ["Messages from the server:", ...messages.map((message) => `- ${message}`)].join("\n");
}

function resultSetBlocks(execution: SqlExecution): string[] {
  const blocks = execution.resultSets.map((set, index) => resultSetBlock(set, index + 1));
  const omitted = execution.omittedResultSets > 0 ? [`[${execution.omittedResultSets} more result set(s) not shown]`] : [];

  return [...blocks, ...omitted];
}

function resultSetBlock(set: SqlRows, number: number): string {
  const note = set.truncated ? "\n\n[first 200 rows only: narrow the SELECT]" : "";

  return `Result set ${number} (${set.rows.length} row(s)):\n\n${toMarkdownTable(set.columns, set.rows)}${note}`;
}
