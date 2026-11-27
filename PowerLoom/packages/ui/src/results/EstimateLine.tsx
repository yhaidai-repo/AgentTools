import { estimateStageLine } from "@powerloom/core/src/estimateStageLine";
import type { pbiEstimate } from "@powerloom/db";
import React from "react";
import { MarkdownInline } from "../components/MarkdownInline";

// A PBI's estimate row or a task's: they share these columns.
type EstimateRow = Pick<typeof pbiEstimate.$inferSelect, "humanHours" | "agentHours" | "userHours" | "stages" | "complexity" | "confidence" | "basis">;

// One agent estimate (record_estimate): the totals, the stages, then why; the result block's header says who gave it. A
// refinement estimate from before record_estimate has no agent hours, one without stages no user hours.
export function EstimateLine({ estimate }: { estimate: EstimateRow }) {
  return (
    <>
      <p>
        <strong>{Number(estimate.humanHours)} h human</strong> · <strong>{estimate.agentHours === null ? "agent h not given" : `${Number(estimate.agentHours)} h agent`}</strong>
        {estimate.userHours !== null && <> · <strong>{Number(estimate.userHours)} h you</strong></>}
        {estimate.complexity !== null && <> · complexity {estimate.complexity}/5</>}
        {estimate.confidence !== null && <> · confidence {estimate.confidence}</>}
      </p>
      {estimate.stages && (
        <ul>
          {estimate.stages.map((stage) => <li key={stage.stage}>{estimateStageLine(stage)}</li>)}
        </ul>
      )}
      {estimate.basis && <p className="muted">Basis: <MarkdownInline text={estimate.basis} /></p>}
    </>
  );
}
