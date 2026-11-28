"use client";

import { useActionState } from "react";
import { ResultLine } from "@/components/ResultLine";
import { ResultMark } from "@/components/ResultMark";
import type { ActionResult } from "@/models/ActionResult";
import { clearProviderLimit, runAgentNow, setAgentsPaused } from "./actions";
import { useRunNowReport } from "./RunNowResults";

// Pauses or resumes every agent from the page head (user decision 2026-10-18): a switch that shows the state.
export function PauseSwitch({ isPaused }: { isPaused: boolean }) {
  const [result, action, isPending] = useActionState<ActionResult | null>(() => setAgentsPaused(!isPaused), null);

  return (
    <form action={action} className="pause-switch-form">
      <button type="submit" className={`pause-switch${isPaused ? " paused" : ""}`} disabled={isPending} title={isPaused ? "Resumes every agent" : "Pauses every agent: nothing new starts, running runs finish"}>
        {isPaused ? "Agents paused" : "Agents running"}
        <span className="pause-knob" aria-hidden="true" />
      </button>
      {result && !result.ok && <span className="result-error">{result.message}</span>}
    </form>
  );
}

// A button that runs one action and shows its error beside it; Resume and a provider's Clear are two of them.
function ActionButton({ label, pendingLabel, title, run }: { label: string; pendingLabel: string; title?: string; run: () => Promise<ActionResult> }) {
  const [result, action, isPending] = useActionState<ActionResult | null>(run, null);

  return (
    <form action={action} className="actions">
      <button type="submit" disabled={isPending} title={title}>{isPending ? pendingLabel : label}</button>
      {result && !result.ok && <span className="result-error">{result.message}</span>}
    </form>
  );
}

export function ResumeButton() {
  return <ActionButton label="Resume" pendingLabel="Resuming…" run={() => setAgentsPaused(false)} />;
}

// Clear on a provider's banner: that provider's agents may start again; a pause of all agents and the other holds stay.
export function ClearLimitButton({ provider }: { provider: string }) {
  return <ActionButton label="Clear" pendingLabel="Clearing…" title="Lets this provider's agents start again now; if the limit is still on, the next run that hits it holds them again" run={() => clearProviderLimit(provider)} />;
}

export function RunNowButton({ agentId, disabled, isPrimary = false }: { agentId: string; disabled: boolean; isPrimary?: boolean }) {
  const report = useRunNowReport();
  const [result, action, isPending] = useActionState<ActionResult | null>(async () => {
    const answer = await runAgentNow(agentId);

    report?.(answer);

    return answer;
  }, null);

  return (
    <form action={action} className="actions">
      <button type="submit" className={isPrimary ? undefined : "secondary small"} disabled={disabled || isPending}>{isPending ? "Starting…" : "Run now"}</button>
      {report ? <ResultMark result={result} /> : <ResultLine result={result} />}
    </form>
  );
}
