"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LocalTime, StationLine, confirmDialog } from "@powerloom/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cancelExecutionAction } from "@/app/actions";
import { runsSignature } from "@/lib/executionRuns";
import { stationsOf } from "@/lib/stations";
import type { ExecutionView as View } from "@/lib/views";
import type { FlowAgent } from "@/models/FlowAgent";
import { CurrentRuns } from "./CurrentRuns";
import { StatusBadge } from "./StatusBadge";
import { TargetLink } from "./TargetLink";

const POLL_MS = 3000;

// One execution: its stations line, the run in progress and the results of every run (drawn by the page: `results`), with
// Cancel while it runs. While running, the page asks /api/executions/<id> every three seconds (quiet while the tab is hidden);
// when a run starts or ends, the results are drawn again.
export function ExecutionView({ initial, agents, results }: { initial: View; agents: FlowAgent[]; results: ReactNode }) {
  const router = useRouter();
  const [execution, setExecution] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = execution.status === "running";
  const drawnRuns = useRef(runsSignature(initial.runs));

  useEffect(() => {
    drawnRuns.current = runsSignature(initial.runs);
    setExecution(initial);
  }, [initial]);

  useEffect(() => {
    if (!running) return;

    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;

      const fresh = await fetchExecution(execution.id);

      if (fresh) setExecution(fresh);

      if (fresh && runsSignature(fresh.runs) !== drawnRuns.current) {
        drawnRuns.current = runsSignature(fresh.runs);
        router.refresh();
      }
    }, POLL_MS);

    return () => clearInterval(timer);
  }, [running, execution.id, router]);

  const cancel = async () => {
    const isConfirmed = await confirmDialog({ message: `Cancel execution ${execution.id}? Its waiting tasks are cancelled; a running one finishes its run.`, confirmLabel: "Cancel execution", isDanger: true });

    if (!isConfirmed) {
      return;
    }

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
    <div className="execution ui-views">
      <div className="editor-bar">
        <Link href="/executions" className="muted">← Executions</Link>
        <h1 className="exec-title"><code>{execution.id}</code></h1>
        <span className="muted">of <Link href={`/?flow=${encodeURIComponent(execution.flowId)}`}>{execution.flowName}</Link> v{execution.flowVersion}</span>
        <span className="muted">for <TargetLink target={execution.target} /></span>
        <StatusBadge tone={execution.status} />
        <span className="spacer" />
        <Link href={`/runs?execution=${encodeURIComponent(execution.id)}`} className="button-link" title="The runs of this execution">Runs</Link>
        <Link href={`/tasks?execution=${encodeURIComponent(execution.id)}`} className="button-link" title="The tasks of this execution">Tasks</Link>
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
      {results}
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
