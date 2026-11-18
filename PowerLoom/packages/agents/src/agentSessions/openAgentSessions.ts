import type { AgentDefinition } from "@agenttools/config";
import type { localItem } from "@powerloom/db";
import type { AgentRunSession } from "../AgentRunSession";
import type { TaskContext } from "../models/TaskContext";
import type { ToolsetInput } from "../toolset/models/ToolsetInput";
import { AgentSessions } from "./AgentSessions";
import { AgentSessionRun } from "./AgentSessionRun";
import type { SessionAccess } from "./models/SessionAccess";
import type { SessionCaller } from "./models/SessionCaller";
import type { SessionWorkerInfo } from "./models/SessionWorkerInfo";

type ItemRow = typeof localItem.$inferSelect;

/** The run's agent session tools and their state, when the run may start sessions: its Config names agents to start, the runner has parallel
 *  slots to lend, and it isn't itself an agent session's worker. Null otherwise: the run has no session tools. */
export async function openAgentSessions(context: TaskContext, session: AgentRunSession, task: ItemRow, input: ToolsetInput): Promise<SessionAccess | null> {
  const { deps, agent } = context;

  if (input.isAgentSession || !deps.agentSessionSlots || (agent.canStartAgents ?? []).length === 0) {
    return null;
  }

  const workers = await availableWorkers(context);

  if (workers.length === 0) {
    return null;
  }

  const runner = new AgentSessionRun(deps, { askerLabel: agent.label, vault: task.vault, pbiId: task.pbiId });
  const calls = new AgentSessions(callerOf(context, session), (id) => deps.config.get(id), runner, deps.agentSessionSlots, { maxWaitMs: maxWaitMsOf(agent) });

  return { calls, workers };
}

// One waiting call never holds a tool call as long as the caller's whole run may last: a minute less (at least half a minute),
// so the provider's tool timeout (the run's time plus a margin, see the Codex options) never cuts it.
function maxWaitMsOf(agent: AgentDefinition): number {
  return Math.max(30_000, agent.limits.timeoutMinutes * 60_000 - 60_000);
}

// The agents the Config names that exist and are switched on, as the tool's description lists them; never the caller itself.
async function availableWorkers(context: TaskContext): Promise<SessionWorkerInfo[]> {
  const ids = (context.agent.canStartAgents ?? []).filter((id) => id !== context.agent.id);
  const found = await Promise.all(ids.map((id) => context.deps.config.get(id)));

  return found.filter((worker): worker is AgentDefinition => worker !== null && worker.enabled).map((worker) => ({ id: worker.id, label: worker.label, description: worker.description }));
}

function callerOf(context: TaskContext, session: AgentRunSession): SessionCaller {
  const { agent, deps } = context;

  return {
    agent,
    runId: session.runId,
    remainingBudgetUsd: () => (agent.budgets.perRunUsd > 0 ? agent.budgets.perRunUsd - session.spentUsd : Infinity),
    addSpend: (usd) => session.addSessionCost(usd),
    stop: deps.stop,
  };
}
