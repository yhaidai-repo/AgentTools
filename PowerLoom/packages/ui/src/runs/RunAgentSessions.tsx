import Link from "next/link";
import type { RunAgentSessionView } from "@powerloom/core";
import { Panel } from "../components/Panel";
import type { RunHrefs } from "../models/RunHrefs";

// The live sessions the agent started with other agents (start_agent, send_to_agent): who, what it told them, the first line
// of the answer and the cost, each linking to the worker's own run. Their cost is counted in this run's budget.
export function RunAgentSessions({ agentSessions, hrefs }: { agentSessions: RunAgentSessionView[]; hrefs: RunHrefs }) {
  if (agentSessions.length === 0) {
    return null;
  }

  return (
    <Panel title={<span>Agent sessions <small>live</small></span>}>
      <div className="item-rows">
        {agentSessions.map((item) => (
          <div key={item.runId} className="item-row">
            <span className={item.answer ? "dot ok" : item.outcome === "running" ? "dot" : "dot error"} />
            <span className="item-title">
              <Link href={hrefs.run(item.runId)}>{item.worker}</Link>{item.isFollowUp ? " · next message" : ""}: {item.message}
              <span className="file-meta">{item.answer ?? item.error ?? (item.outcome === "running" ? "working…" : item.outcome)}</span>
            </span>
            <span className="item-state">{item.costUsd === null ? "" : `$${item.costUsd.toFixed(4)}`}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}
