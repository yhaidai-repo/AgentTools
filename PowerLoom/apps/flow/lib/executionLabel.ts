import type { ExecutionLabelSource } from "@/models/ExecutionLabelSource";

const LABEL_SEPARATOR = " · ";

/** What an execution runs for, as its page's heading and the Executions list name it: "PBI-<id> · <title>", else its task's title. */
export function executionLabelOf(source: ExecutionLabelSource): string {
  if (source.pbiId === null) {
    return source.taskLabel;
  }

  const pbiLabel = `PBI-${source.pbiId}`;

  return source.pbiTitle === null ? pbiLabel : `${pbiLabel}${LABEL_SEPARATOR}${source.pbiTitle}`;
}
