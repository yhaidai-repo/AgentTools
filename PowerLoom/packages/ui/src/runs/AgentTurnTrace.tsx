"use client";

import { useState } from "react";
import type { StoredTraceEvent } from "@agenttools/usage";
import { TraceView } from "./TraceView";

interface AgentTurnTraceProps {
  runId: number;
  /** The app's server action that loads a run's events. */
  loadRunEvents: (runId: number) => Promise<StoredTraceEvent[]>;
}

// The worker's own messages and tool calls, read when the fold opens: its run's trace, the same lines as its run page.
export function AgentTurnTrace({ runId, loadRunEvents }: AgentTurnTraceProps) {
  const [events, setEvents] = useState<StoredTraceEvent[] | null>(null);

  function toggle(isOpen: boolean): void {
    if (isOpen && events === null) {
      void loadRunEvents(runId).then(setEvents);
    }
  }

  return (
    <details className="agent-turn-text" onToggle={(event) => toggle(event.currentTarget.open)}>
      <summary><span className="fold-mark" aria-hidden="true">›</span><span className="agent-turn-label">Trace</span><span className="agent-turn-preview">its messages and tool calls</span></summary>
      <div className="agent-turn-trace">{events ? <TraceView events={events} /> : <p className="hint">Loading…</p>}</div>
    </details>
  );
}
