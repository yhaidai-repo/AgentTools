import type { ExecutionView } from "./views";
import { resultUrl } from "./webUrl";

/** The step's result on the execution page (its task's card there is the anchor); only a step with a finished run has one. */
export function resultHrefOf(view: Pick<ExecutionView, "id" | "runs">, nodeId: string): string | undefined {
  const finished = view.runs.filter((run) => run.nodeId === nodeId && !run.isLiveSession && run.outcome !== "running");
  const last = finished.at(-1);

  return last ? resultUrl(view.id, last.taskId) : undefined;
}
