"use client";

import { useState } from "react";
import { loadTrace } from "../lib/loadTrace";
import type { AgentTurnTraceProps } from "../models/AgentTurnTraceProps";
import type { TraceLoad } from "../models/TraceLoad";
import { TraceView } from "./TraceView";

// The worker's own messages and tool calls, read when the fold opens: its run's trace, the same lines as its run page. A load that fails says so and can be retried.
export function AgentTurnTrace({ runId, loadRunEvents }: AgentTurnTraceProps) {
  const [loaded, setLoaded] = useState<TraceLoad | null>(null);

  function load(): void {
    setLoaded(null);
    void loadTrace(loadRunEvents, runId).then(setLoaded);
  }

  function toggle(isOpen: boolean): void {
    if (isOpen && loaded === null) {
      load();
    }
  }

  return (
    <details className="agent-turn-text" onToggle={(event) => toggle(event.currentTarget.open)}>
      <summary><span className="fold-mark" aria-hidden="true">›</span><span className="agent-turn-label">Trace</span><span className="agent-turn-preview">its messages and tool calls</span></summary>
      <div className="agent-turn-trace"><TraceBody loaded={loaded} onRetry={load} /></div>
    </details>
  );
}

function TraceBody({ loaded, onRetry }: { loaded: TraceLoad | null; onRetry: () => void }) {
  if (loaded === null) {
    return <p className="hint">Loading…</p>;
  }

  if (loaded.status === "failed") {
    return <p className="hint">Couldn&apos;t load the trace. <button type="button" className="link-button" onClick={onRetry}>Retry</button></p>;
  }

  return <TraceView events={loaded.events} />;
}
