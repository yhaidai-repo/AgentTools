import type { ToolCallContext, ToolDefinition, ToolResult } from "@agenttools/runtime";
import type { RunUse } from "./models/RunUse";

// Past this share of the turns or the budget the note asks for the result: the run stops at 100% and only a written
// result survives it whole.
const WRITE_NOW_SHARE = 0.8;

// The line withNote appends to a result.
const APPENDED_NOTE = /\n\[turns: about \d+ of \d+[^\n]*$/;

type Restore = NonNullable<ToolDefinition<any>["restore"]>;

// Every tool result the main agent reads ends with what the run has used of its turns and budget. Agents use their limits
// well only when they can see them (budget-aware tool use, BATS 2025); before, runs ran out of turns without a saved
// answer. A sub-agent's results get no note: the turns are not its own, and the result to write is the main agent's.
export function withLimitNotes(tools: ToolDefinition<any>[], use: () => RunUse, resultTool: string): ToolDefinition<any>[] {
  return tools.map((tool) => ({
    ...tool,
    handler: async (input: Record<string, unknown>, call?: ToolCallContext) => {
      const result = await tool.handler(input, call);

      return call?.isSubAgent ? result : withNote(result, use(), resultTool);
    },
    ...(tool.restore ? { restore: withoutNote(tool.restore) } : {}),
  }));
}

export function limitNote(use: RunUse, resultTool: string): string {
  const turnShare = use.maxTurns > 0 ? use.turns / use.maxTurns : 0;
  const budgetShare = use.budgetUsd > 0 ? use.spentUsd / use.budgetUsd : 0;
  const budget = use.budgetUsd > 0 ? [`budget: $${use.spentUsd.toFixed(2)} of $${use.budgetUsd.toFixed(2)} used, ${Math.round(budgetShare * 100)}%`] : [];
  const note = `[${[`turns: about ${use.turns} of ${use.maxTurns}`, ...budget].join("; ")}]`;

  return Math.max(turnShare, budgetShare) >= WRITE_NOW_SHARE ? `${note} Write your result now with ${resultTool} (status partial if you aren't done); the run stops at its limit.` : note;
}

// A continued run restores from a result as its conversation kept it, note included. Without the note, what a tool ended
// its own result with (a read's source id) is at the end again.
function withoutNote(restore: Restore): Restore {
  return (input, output) => restore(input, output.replace(APPENDED_NOTE, ""));
}

function withNote(result: ToolResult, use: RunUse, resultTool: string): ToolResult {
  return { ...result, text: `${result.text}\n${limitNote(use, resultTool)}` };
}
