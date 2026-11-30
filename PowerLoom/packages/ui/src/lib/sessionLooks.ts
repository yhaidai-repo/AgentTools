// The browser bundle must not pull core's barrel (see traceLooks): the session read model is imported by its path.
import { MAIN_SESSION_ID, sessionDurationMs, sessionOfOutput } from "@powerloom/core/src/agentRuns/runSessions";
import type { RunSession } from "@powerloom/core/src/models/RunSession";
import type { RunSessionStatus } from "@powerloom/core/src/models/RunSessionStatus";
import type { RunSessionTrace } from "@powerloom/core/src/models/RunSessionTrace";
import { formatDuration, formatTokens, formatUsd } from "./format";

// The dots of run outcomes (runOutcomes): pulsing while it runs, rose when it failed, amber when it ended early or its
// end never reached the trace.
const DOT_OF_STATUS: Record<RunSessionStatus, string> = { running: "running", completed: "ok", failed: "error", stopped: "warn", unfinished: "warn", lost: "warn" };

export function sessionDot(status: RunSessionStatus): string {
  return DOT_OF_STATUS[status];
}

export function sessionLabel(session: RunSession): string {
  if (session.id === MAIN_SESSION_ID) {
    return "main";
  }

  return session.name ?? (session.kind === "background_task" ? "background task" : "sub-agent");
}

// Status, duration, tokens, tool uses, and for a sub-agent its model and its share of the run's cost, as far as the trace told them.
export function sessionFacts(session: RunSession): string {
  const duration = sessionDurationMs(session);
  const facts = [
    session.status,
    duration === null ? null : formatDuration(duration),
    session.usage.totalTokens === null ? null : `${formatTokens(session.usage.totalTokens)} tokens`,
    session.usage.toolUses === null ? null : `${session.usage.toolUses} tools`,
    session.background ? "background" : null,
    ...subAgentFacts(session),
  ];

  return facts.filter((fact) => fact !== null).join(" · ");
}

// A sub-agent says which model it ran on, or that the trace did not record it, and what it cost: its share needs the model. A
// background task says its model the same way; the run's cost is not split to it.
function subAgentFacts(session: RunSession): string[] {
  if (session.kind === "background_task") {
    return [modelFact(session)];
  }

  return session.kind === "subagent" ? [modelFact(session), costFact(session)] : [];
}

function modelFact(session: RunSession): string {
  return session.modelLabel ?? session.model ?? "model not recorded";
}

function costFact(session: RunSession): string {
  if (session.costShare !== null) {
    return `≈ ${formatUsd(session.costShare.usd)}`;
  }

  return session.model ? "cost is part of the run's" : "cost share needs the model";
}

// A sub-agent's cost as far as it is known: its share of the run's recorded cost, split by the tokens each part used. The runtime books a
// sub-agent's spend only into the run's total, so without a recorded run cost or the sub-agent's model it is only said to be part of it.
export function sessionCostText(session: RunSession): string {
  if (session.costShare === null) {
    return session.kind === "subagent" && !session.model ? "included in this run's cost; its share needs the model, which the trace did not record" : "included in this run's cost";
  }

  return `≈ ${formatUsd(session.costShare.usd)} of this run's ${formatUsd(session.costShare.ofRunUsd)} (share by tokens)`;
}

// The sub-session that made each output, by its label; outputs of the main session are left out.
export function outputProducers(trace: RunSessionTrace, outputs: string[]): Record<string, string> {
  const labels = new Map(trace.sessions.map((session) => [session.id, sessionLabel(session)]));
  const made = outputs.map((output) => [output, sessionOfOutput(trace, output)] as const).filter(([, sessionId]) => sessionId !== MAIN_SESSION_ID);

  return Object.fromEntries(made.map(([output, sessionId]) => [output, labels.get(sessionId) ?? sessionId]));
}
