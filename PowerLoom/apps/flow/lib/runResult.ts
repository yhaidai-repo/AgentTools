import type { FlowRunEstimate } from "@powerloom/core/src/models/FlowRunEstimate";
import type { RunView } from "./views";

export interface ShownResult {
  kind: "error" | "outputs" | "none";
  text: string;
}

/** What the Results section shows of a run that wrote no result of its own: its error, else the names of its outputs, else nothing. */
export function shownResultOf(run: Pick<RunView, "error" | "outputs">): ShownResult {
  if (run.error) {
    return { kind: "error", text: run.error };
  }

  return run.outputs.length > 0 ? { kind: "outputs", text: run.outputs.join(", ") } : { kind: "none", text: "" };
}

/** The estimate in a run's header: "Estimate 4 h, agent 1.5 h"; a PBI's says so. */
export function estimateText(estimate: FlowRunEstimate): string {
  const agent = estimate.agentHours === null ? "" : `, agent ${hours(estimate.agentHours)}`;

  return `${estimate.of === "pbi" ? "PBI estimate" : "Estimate"} ${hours(estimate.humanHours)}${agent}`;
}

function hours(value: number): string {
  return `${Math.round(value * 10) / 10} h`;
}
