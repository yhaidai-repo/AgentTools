import type { AgentDefinition } from "@agenttools/config";
import type { SessionChoice } from "@/models/SessionChoice";

// The agents this one may start live sessions with (start_agent and the tools after it): each is a chip that lights up when chosen, as the task types are.
export function AgentSessionsField({ agent, startable }: { agent: AgentDefinition; startable: SessionChoice[] }) {
  const chosen = agent.canStartAgents ?? [];

  return (
    <div className="field">
      <span>Can start sessions with these agents<small>gives it start_agent, send_to_agent, agent_status and stop_agent: it talks to that agent live and waits for the answer or carries on; what comes back is only information for it</small></span>
      <div className="repo-chips">
        {startable.map((other) => (
          <label key={other.id} className="repo-check">
            <input type="checkbox" name="canStartAgents" value={other.id} defaultChecked={chosen.includes(other.id)} />
            <span title={other.id}>{other.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
