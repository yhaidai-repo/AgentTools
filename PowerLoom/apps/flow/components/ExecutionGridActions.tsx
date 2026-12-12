"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { gridActionsOffered } from "@/lib/executionRerun";
import { fetchExecution } from "@/lib/fetchExecution";
import type { ExecutionView } from "@/lib/views";
import { useExecutionActions } from "./useExecutionActions";

interface ExecutionGridActionsProps {
  id: string;
  status: ExecutionView["status"];
  startedOverAs: string | null;
  /** The configured agents' names, as pairs (they cross from the server page), for the steps Resume names. */
  agentLabels: readonly (readonly [string, string])[];
  /** Whether Resume is offered, when the line knows the steps of the execution (the Tasks grid); left out, only a stopped execution offers it. */
  offersContinue?: boolean;
}

// Stop and Resume of one execution on a grid line, the same actions, windows and refusals as the execution page (useExecutionActions).
export function ExecutionGridActions({ id, status, startedOverAs, agentLabels, offersContinue }: ExecutionGridActionsProps) {
  const router = useRouter();
  const labels = useMemo(() => new Map(agentLabels), [agentLabels]);
  const refresh = async () => router.refresh();
  const actions = useExecutionActions(() => fetchExecution(id), labels, { onRerun: refresh, onStartedOver: refresh, onCancelled: refresh });
  const offered = gridActionsOffered({ status, startedOverAs });
  const offersResume = offersContinue ?? offered.rerun;

  if (!offersResume && !offered.cancel) {
    return null;
  }

  return (
    <span className="grid-actions">
      {offersResume &&<button type="button" className="small secondary" title="Reopen its stopped steps" onClick={actions.rerun} disabled={actions.busy}>Resume</button>}
      {offered.cancel && <button type="button" className="small danger" title="Cancel its waiting tasks and stop its running agents" onClick={actions.cancel} disabled={actions.busy}>Stop</button>}
      {actions.problem && <span className="grid-actions-problem" role="alert" title={actions.problem}>{actions.problem}</span>}
    </span>
  );
}
