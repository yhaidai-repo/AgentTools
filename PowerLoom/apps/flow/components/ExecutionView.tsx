"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LocalTime, StationLine } from "@powerloom/ui";
import { useEffect, useState } from "react";
import { cancelExecutionAction } from "@/app/actions";
import { stationsOf } from "@/lib/stations";
import type { ExecutionView as View } from "@/lib/views";
import type { FlowAgent } from "@/models/FlowAgent";
import { CurrentRuns } from "./CurrentRuns";
import { RunResults } from "./RunResults";
import { StatusBadge } from "./StatusBadge";

const POLL_MS = 3000;

// One execution: its stations line, the run in progress and the results of every run, with the links into the web app,
// Cancel while it runs. While running, the page asks /api/executions/<id> every three seconds (quiet while the tab is hidden).
export function ExecutionView({ initial, agents }: { initial: View; agents: FlowAgent[] }) {
  const router = useRouter();
  const [execution, setExecution] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = execution.status === "running";

  useEffect(() => setExecution(initial), [initial]);

  useEffect(() => {
    if (!running) return;

    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;

      const fresh = await fetchExecution(execution.id);

      if (fresh) setExecution(fresh);
    }, POLL_MS);

    return () => clearInterval(timer);
  }, [running, execution.id]);

  const cancel = async () => {
    if (!window.confirm(`Cancel execution ${execution.id}? Its waiting tasks are cancelled; a running one finishes its run.`)) return;
    setBusy(true);

    const outcome = await cancelExecutionAction(execution.id);

    if (outcome.ok) {
      setError(null);
      const fresh = await fetchExecution(execution.id);

      if (fresh) setExecution(fresh);
      router.refresh();
    } else {
      setError(outcome.error);
    }
    setBusy(false);
  };

  const currentRuns = execution.runs.filter((run) => run.outcome === "running");

  return (
    <div className="execution">
      <div className="editor-bar">
        <Link href="/executions" className="muted">← Executions</Link>
        <h1 className="exec-title"><code>{execution.id}</code></h1>
        <span className="muted">of <Link href={`/?flow=${encodeURIComponent(execution.flowId)}`}>{execution.flowName}</Link> v{execution.flowVersion}</span>
        <span className="muted">for <a href={execution.target.url} target="_blank" rel="noreferrer">{execution.target.label} ↗</a></span>
        <StatusBadge tone={execution.status} />
        <span className="spacer" />
        <Link href={`/runs?execution=${encodeURIComponent(execution.id)}`} className="button-link" title="The runs of this execution">Runs</Link>
        {running && <button type="button" className="danger" onClick={cancel} disabled={busy}>{busy ? "Cancelling…" : "Cancel"}</button>}
      </div>
      <div className="run-bar">
        <span className="text">started <LocalTime date={execution.startedAt} />{execution.finishedAt && <>, finished <LocalTime date={execution.finishedAt} /></>}</span>
        {running && <span className="text live">live</span>}
      </div>
      {execution.error && <div className="problems">{execution.error}</div>}
      {error && <div className="problems">{error}</div>}
      <StationLine stations={stationsOf(execution, agents)} running={currentRuns.length > 0} />
      {running && <CurrentRuns runs={currentRuns} />}
      <RunResults runs={execution.runs} />
    </div>
  );
}

async function fetchExecution(id: string): Promise<View | null> {
  try {
    const response = await fetch(`/api/executions/${encodeURIComponent(id)}`, { cache: "no-store" });

    return response.ok ? ((await response.json()) as View) : null;
  } catch {
    return null;
  }
}
