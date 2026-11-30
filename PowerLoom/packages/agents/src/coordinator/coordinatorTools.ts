import type { AgentDefinition } from "@agenttools/config";
import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import type { DailyBudgetSnapshot } from "@agenttools/usage";
import type { RunUse } from "../limits/models/RunUse";
import type { CoordinatorSources } from "./models/CoordinatorSources";

export const COORDINATOR_TOOLS_INTEGRATION = "coordinatorTools";
export const EXECUTION_BUDGET_TOOL = "execution_budget";

const UNKNOWN_SLOTS = "this runner doesn't report its parallel slots";

// Coordinator tools: a Config grant of its own, apart from the agents a run may start and from any skill. Only an agent whose
// Config switches it on gets them, and only then are their sources built.
export function hasCoordinatorTools(agent: AgentDefinition): boolean {
  return agent.capabilities.integrations?.[COORDINATOR_TOOLS_INTEGRATION] === true;
}

// The grant's reading tool (its recording tools: createCoordinationRecordTools). It reads; the runtime keeps enforcing every limit.
export function createCoordinatorTools(agent: AgentDefinition, sources: () => CoordinatorSources): ToolDefinition<any>[] {
  if (!hasCoordinatorTools(agent)) {
    return [];
  }

  return [executionBudgetTool(sources())];
}

function executionBudgetTool(sources: CoordinatorSources) {
  return defineTool({
    name: EXECUTION_BUDGET_TOOL,
    annotations: { readOnly: true, destructive: false },
    description: "Read the budget your run works within, as PowerLoom counts it now: your run's turns (approximateTurns counts your own tool calls, close to the runtime's turns; sub-agents don't count against maxTurns), its sub-agents' turns (subAgentTurns, all together; each is capped at subAgentMaxTurns) and budget with what remains, your agent's and the shared daily budget (spent, reserved by runs in progress, limit and remaining, below zero once overrun), and the runner's free parallel slots, or why they are unknown. Only your own run; it changes nothing, and the limits stay enforced as before.",
    input: {},
    handler: async () => ({ text: JSON.stringify(await executionBudgetOf(sources), null, 2) }),
  });
}

/** What execution_budget reads, as the Coordinator's <execution-flow> block reads it too: the run's use, the daily budgets and the runner's slots. */
export async function executionBudgetOf(sources: CoordinatorSources) {
  return { run: runOf(sources.use()), daily: await dailyOf(sources), slots: await slotsOf(sources.slots) };
}

// The run's turns come from the run meter, which counts the main agent's tool calls: near the runtime's turn count, not the same.
function runOf(use: RunUse) {
  return { approximateTurns: use.turns, maxTurns: use.maxTurns, subAgentTurns: use.subAgentTurns, subAgentMaxTurns: use.subAgentMaxTurns, spentUsd: use.spentUsd, budgetUsd: use.budgetUsd, remainingUsd: use.budgetUsd - use.spentUsd };
}

async function dailyOf(sources: CoordinatorSources) {
  const budgets = await sources.guard.snapshot({ agent: sources.agentId });

  return budgets.map(dailyEntryOf);
}

function dailyEntryOf(budget: DailyBudgetSnapshot) {
  return { scope: budget.match.agent === undefined ? "shared" : "agent", spentUsd: budget.spentUsd, reservedUsd: budget.reservedUsd, limitUsd: budget.limitUsd, remainingUsd: budget.remainingUsd };
}

// A runner that tells no slots leaves its capacity unknown, and a read that fails says so: never a made-up number.
async function slotsOf(slots: CoordinatorSources["slots"]) {
  if (!slots?.status) {
    return { known: false, reason: UNKNOWN_SLOTS };
  }

  try {
    return { known: true, ...(await slots.status()) };
  } catch (error) {
    return { known: false, reason: `the runner couldn't read its slots: ${messageOf(error)}` };
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
