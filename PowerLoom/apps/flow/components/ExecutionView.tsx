"use client";

import { useRouter } from "next/navigation";
import { LocalNote, confirmDialog, noticeDialog, type AgentColorSource } from "@powerloom/ui";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cancelExecutionAction } from "@/app/actions";
import { cancelExecutionOptions } from "@/lib/cancelExecutionOptions";
import { tellWarnings } from "@/lib/executionActionRunner";
import { drawnSignature } from "@/lib/executionRuns";
import { executionUrl } from "@/lib/webUrl";
import type { ExecutionView as View } from "@/lib/views";
import type { FlowAgent } from "@/models/FlowAgent";
import type { StepAgents } from "@/models/StepAgents";
import { ExecutionBugs } from "./ExecutionBugs";
import { ExecutionHeader } from "./ExecutionHeader";
import { ExecutionSteps } from "./ExecutionSteps";
import { ExecutionWaitingItems } from "./ExecutionWaitingItems";
import { LinkedExecutions } from "./LinkedExecutions";
import { RetiredFollowUps } from "./RetiredFollowUps";
import { useExecutionActions } from "./useExecutionActions";

const POLL_MS = 3000;

// One execution: its header (with Cancel while it runs and a strip per run in progress), its steps drawn left to right and the results of every
// run (drawn by the page: `results`). While running, the page asks /api/executions/<id> every three seconds (quiet while the tab is hidden);
// when a run or an agent session starts or ends, or an item of the execution changes status, the results are drawn again.
export function ExecutionView({ initial, agents, agentColors, results }: { initial: View; agents: FlowAgent[]; /** Every stored agent in the config's order with its chosen colour: a step card's colour is its agent's. */ agentColors: AgentColorSource[]; results: ReactNode }) {
  const router = useRouter();
  const [execution, setExecution] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = execution.status === "running";
  const drawn = useRef(drawnSignature(initial));
  const isReading = useRef(false);

  useEffect(() => {
    drawn.current = drawnSignature(initial);
    setExecution(initial);
  }, [initial]);

  useEffect(() => {
    if (!running) return;

    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible" || isReading.current) return;

      isReading.current = true;

      const fresh = await fetchExecution(execution.id);

      isReading.current = false;

      if (fresh) setExecution(fresh);

      if (fresh && drawnSignature(fresh) !== drawn.current) {
        drawn.current = drawnSignature(fresh);
        router.refresh();
      }
    }, POLL_MS);

    return () => clearInterval(timer);
  }, [running, execution.id, router]);

  const cancel = async () => {
    const isConfirmed = await confirmDialog(cancelExecutionOptions(execution.id));

    if (!isConfirmed) {
      return;
    }

    setBusy(true);

    const outcome = await cancelExecutionAction(execution.id);

    if (outcome.ok) {
      await tellWarnings(outcome.value.warnings, noticeDialog);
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
  const stepAgents = useMemo<StepAgents>(() => ({ labels, colors: agentColors }), [labels, agentColors]);
  const showFresh = async () => {
    const fresh = await fetchExecution(execution.id);

    if (fresh) {
      setExecution(fresh);
    }

    router.refresh();
  };
  const actions = useExecutionActions(execution, labels, { onRerun: showFresh, onStartedOver: async (executionId) => router.push(executionUrl(executionId)) });

  return (
    <div className="execution ui-views">
      <ExecutionHeader execution={execution} labels={labels} agents={agents} busy={busy || actions.busy} isCancelling={busy} onCancel={cancel} actions={actions} />
      {execution.error && <div className="problems"><LocalNote text={execution.error} /></div>}
      {error && <div className="problems">{error}</div>}
      {actions.problem && <div className="problems"><LinkedExecutions text={actions.problem} /></div>}
      {execution.bugs.length > 0 && <ExecutionBugs bugs={execution.bugs} />}
      <ExecutionWaitingItems execution={execution} />
      <RetiredFollowUps followUps={execution.retiredFollowUps} />
      <ExecutionSteps view={execution} agents={stepAgents} />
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
