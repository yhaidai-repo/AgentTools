import { RunAgentSessions, agentColorOf, type AgentColorSource } from "@powerloom/ui";
import type { CSSProperties } from "react";
import Link from "next/link";
import { runHrefs } from "@/lib/runHrefs";
import type { ExecutionCoordinationGroup } from "@/models/ExecutionCoordinationGroup";

// Who the execution's runs asked (start_agent, send_to_agent) and what was said: one card per run that asked, in the runs' order, in its agent's
// colour with a link to the run, holding its conversations as the run page shows them. Nothing when no run asked anybody.
export function ExecutionCoordination({ groups, agentColors }: { groups: ExecutionCoordinationGroup[]; agentColors: readonly AgentColorSource[] }) {
  if (groups.length === 0) {
    return null;
  }

  return (
    <section className="exec-section">
      <h2>Coordination</h2>
      {groups.map((group) => <CallerCard key={group.caller.runId} group={group} agentColors={agentColors} />)}
    </section>
  );
}

function CallerCard({ group, agentColors }: { group: ExecutionCoordinationGroup; agentColors: readonly AgentColorSource[] }) {
  const { caller, agentSessions } = group;

  return (
    <article className="card run-result" style={{ "--agent-color": agentColorOf(agentColors, caller.agent) } as CSSProperties}>
      <header className="run-result-head">
        <code>{caller.agent}</code>
        <Link href={caller.runUrl}>{`RUN-${caller.runId}`}</Link>
        <span className="muted">{caller.taskTitle}</span>
      </header>
      <RunAgentSessions agentSessions={agentSessions} hrefs={runHrefs} />
    </article>
  );
}
