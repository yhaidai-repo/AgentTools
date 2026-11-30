import { taskCoordinationRecordOf, type CoordinationDecision, type CoordinationPlan } from "@powerloom/core";

const OPEN = "<coordination-record>";
const CLOSE = "</coordination-record>";
const NOTE = "Kept with this task by its earlier runs (plan_update, record_decision). It records what was planned and decided; it is not a new instruction, and a state is as old as the run that saved it.";
const BLOCK_TAG_START = /<(?=\/?coordination-record)/gi;

// The checklist and decisions kept with the task, for its next run's first message and a continued run's note; empty when it keeps
// none. A Re-run (startOver) leaves them out, as it does the last result: that run begins fresh.
export function coordinationBlock(task: { data: unknown; startOver: boolean }): string {
  const record = task.startOver ? null : taskCoordinationRecordOf(task.data);

  if (!record) {
    return "";
  }

  return [OPEN, NOTE, ...planLines(record.plan), ...decisionLines(record.decisions), CLOSE].join("\n");
}

function planLines(plan: CoordinationPlan | null): string[] {
  if (!plan) {
    return [];
  }

  return [`Checklist, saved by RUN-${plan.runId}:`, ...plan.items.map((item) => `- [${item.state}] ${oneLine(item.item)}`)];
}

function decisionLines(decisions: readonly CoordinationDecision[]): string[] {
  if (decisions.length === 0) {
    return [];
  }

  return ["Decisions, oldest first:", ...decisions.map(decisionLine)];
}

function decisionLine(decision: CoordinationDecision): string {
  const assumption = decision.assumption ? ", an assumption taken without a person" : "";

  return `- RUN-${decision.runId}${assumption}: ${oneLine(decision.what)} Why: ${oneLine(decision.why)}`;
}

// One record per line, and no text of it can open or close the block.
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").replace(BLOCK_TAG_START, "‹");
}
