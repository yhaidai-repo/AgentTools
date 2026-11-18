import { z } from "zod";
import { runRef } from "../agentRuns/vaultRuns";
import type { Command } from "../models/Command";
import type { ToolFailureCount } from "../models/ToolFailureCount";
import { periodStart } from "../periods";
import { loadToolCalls, loadToolFailureCounts } from "../toolCalls/toolCallRecord";
import { limitInput, periodInput, vaultInput } from "./inputs";

const input = z.object({
  vault: vaultInput,
  period: periodInput,
  tool: z.string().trim().min(1).optional().describe("Only this tool's calls, by its name (e.g. run_command)"),
  agent: z.string().trim().min(1).optional().describe("Only this agent's calls (its id)"),
  run: z.number().int().positive().optional().describe("Only this run's calls (the run's number)"),
  outcome: z.enum(["ok", "error", "any"]).default("any").describe("ok: calls that worked; error: calls that failed; any (default): both"),
  limit: limitInput(200, 50),
});

type ListToolCallsInput = z.infer<typeof input>;

interface RecentToolCall {
  at: Date;
  run: string;
  agentId: string;
  tool: string;
  outcome: "ok" | "error";
  durationMs: number;
  error: string | null;
}

// Every tool call of the runs in a period, as the Tools tab's failure count shows its totals.
export const listToolCallsCommand: Command<ListToolCallsInput, { perTool: ToolFailureCount[]; calls: RecentToolCall[] }> = {
  name: "tool.calls",
  effect: "read",
  description: "List the tool calls of agent runs in a period: per tool how many calls and how many failed (the most failed first), and the latest calls with their outcome, duration and, for a failure, a short error text (at most 300 characters). Only the tool's name and outcome are stored, never its inputs: the data access log (access_list) has the requests. Filter by tool, agent, run or outcome; outcome error with a period answers which tools fail most.",
  input,
  async run(context, input) {
    const since = await periodStart(context.db, input.period, input.vault);
    const filter = { vault: input.vault, since, tool: input.tool, agent: input.agent, runId: input.run, outcome: input.outcome };
    const perTool = await loadToolFailureCounts(context.db, filter, input.limit);
    const calls = await loadToolCalls(context.db, filter, input.limit);

    return { ok: true, value: { perTool, calls: calls.map((call) => ({ at: call.at, run: runRef(call.runId), agentId: call.agentId, tool: call.tool, outcome: call.ok ? "ok" : "error", durationMs: call.durationMs, error: call.error })) } };
  },
};
