import type { AgentDefinition } from "@agenttools/config";
import type { localItem } from "@powerloom/db";
import type { AgentRunSession } from "../AgentRunSession";
import type { FlowWorkers } from "../flowWorkers/FlowWorkers";
import type { FlowWorkerRule } from "../flowWorkers/models/FlowWorkerRule";
import type { TaskContext } from "../models/TaskContext";
import type { ToolsetInput } from "../toolset/models/ToolsetInput";
import { AgentSessions } from "./AgentSessions";
import { AgentSessionRun } from "./AgentSessionRun";
import type { SessionAccess } from "./models/SessionAccess";
import type { SessionCaller } from "./models/SessionCaller";
import type { SessionWorkerInfo } from "./models/SessionWorkerInfo";

type ItemRow = typeof localItem.$inferSelect;

/** The run's agent session tools and their state, when the run may start sessions: its Config names agents to start (in an orchestrated
 *  flow its edges lead to them, whatever the Config says), the runner has parallel slots to lend, and it isn't itself an agent session's
 *  worker. Null otherwise: the run has no session tools. `flow`: the run's workers when its task belongs to an orchestrated flow. */
export async function openAgentSessions(context: TaskContext, session: AgentRunSession, task: ItemRow, input: ToolsetInput, flow: FlowWorkers | null = null): Promise<SessionAccess | null> {
  const { deps, agent } = context;

  if (input.isAgentSession || !deps.agentSessionSlots) {
    return null;
  }

  const flowRules = flow?.sessionRules ?? null;
  const workers = await availableWorkers(context, flowRules);

  if (workers.length === 0) {
    return null;
  }

  const runner = new AgentSessionRun(deps, { askerLabel: agent.label, vault: task.vault, pbiId: task.pbiId });
  const caller = { ...callerOf(context, session), flowRules, askApproval: flow ? (workerId: string, message: string) => flow.askToCall(workerId, message) : undefined };
  const calls = new AgentSessions(caller, (id) => deps.config.get(id), runner, deps.agentSessionSlots, { maxWaitMs: maxWaitMsOf(agent) });

  return { calls, workers };
}

// One waiting call never holds a tool call as long as the caller's whole run may last: a minute less (at least half a minute),
// so the provider's tool timeout (the run's time plus a margin, see the Codex options) never cuts it.
function maxWaitMsOf(agent: AgentDefinition): number {
  return Math.max(30_000, agent.limits.timeoutMinutes * 60_000 - 60_000);
}

// The agents the flow's edges lead to, else the ones the Config names, that exist and are switched on, as the tool's description lists
// them; never the caller itself.
async function availableWorkers(context: TaskContext, flowRules: FlowWorkerRule[] | null): Promise<SessionWorkerInfo[]> {
  const named = flowRules?.map((rule) => rule.workerId) ?? context.agent.canStartAgents ?? [];
  const ids = named.filter((id) => id !== context.agent.id);
  const found = await Promise.all(ids.map((id) => context.deps.config.get(id)));

  return found
    .filter((worker): worker is AgentDefinition => worker !== null && worker.enabled)
    .map((worker) => ({ id: worker.id, label: worker.label, description: describedWithin(worker, flowRules) }));
}

// In a flow the description says what holds a worker back, so the caller plans around it.
function describedWithin(worker: AgentDefinition, flowRules: FlowWorkerRule[] | null): string {
  const rule = flowRules?.find((candidate) => candidate.workerId === worker.id);
  const holdBack = rule ? holdBackTextOf(rule) : null;

  return holdBack === null ? worker.description : `${worker.description} ${holdBack}`;
}

function holdBackTextOf(rule: FlowWorkerRule): string | null {
  if (rule.needsApproval) {
    return "The user approves it first: your first start_agent asks them and sends nothing.";
  }

  return rule.refusal === null ? null : `Not startable here: ${rule.refusal}.`;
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
