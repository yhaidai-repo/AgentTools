"use client";

import { useRouter } from "next/navigation";
import { StationLine, confirmDialog } from "@powerloom/ui";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cancelExecutionAction } from "@/app/actions";
import { runsSignature } from "@/lib/executionRuns";
import { executionUrl } from "@/lib/webUrl";
import { stationsOf } from "@/lib/stations";
import type { ExecutionView as View } from "@/lib/views";
import type { FlowAgent } from "@/models/FlowAgent";
import { CurrentRuns } from "./CurrentRuns";
import { ExecutionBugs } from "./ExecutionBugs";
import { ExecutionHeader } from "./ExecutionHeader";
import { LinkedExecutions } from "./LinkedExecutions";
import { useExecutionActions } from "./useExecutionActions";

const POLL_MS = 3000;

// One execution: its header (with Cancel while it runs), its stations line, the run in progress and the results of every
// run (drawn by the page: `results`). While running, the page asks /api/executions/<id> every three seconds (quiet while the tab is hidden);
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

  const labels = useMemo(() => new Map(agents.map((agent) => [agent.id, agent.label])), [agents]);
  const showFresh = async () => {
    const fresh = await fetchExecution(execution.id);

    if (fresh) {
      setExecution(fresh);
    }

    router.refresh();
  };
  const actions = useExecutionActions(execution, labels, { onRerun: showFresh, onStartedOver: async (executionId) => router.push(executionUrl(executionId)) });
  const currentRuns = execution.runs.filter((run) => run.outcome === "running");

  return (
    <div className="execution ui-views">
      <ExecutionHeader execution={execution} busy={busy || actions.busy} isCancelling={busy} onCancel={cancel} actions={actions} />
      {execution.error && <div className="problems">{execution.error}</div>}
      {error && <div className="problems">{error}</div>}
      {actions.problem && <div className="problems"><LinkedExecutions text={actions.problem} /></div>}
      {execution.bugs.length > 0 && <ExecutionBugs bugs={execution.bugs} />}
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
