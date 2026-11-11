import type { ExecutionActionDeps } from "@/models/ExecutionActionDeps";
import type { ExecutionActionHandlers } from "@/models/ExecutionActionHandlers";
import type { ExecutionActionResult } from "@/models/ExecutionActionResult";
import { isStartOver, rerunGroups, rerunMessage, rerunNodeIds, rerunPlanOf, startOverMessage } from "./executionRerun";
import type { ExecutionView } from "./views";

const NOTHING: ExecutionActionResult = { problem: null, executionId: null };

// Re-run and Start over of one execution, each asking first (the window names the steps and says the runs are paid) and then
// running the command; the windows and server actions come in `deps`, so a test can fake them. A refusal comes back as `problem`.
export async function rerunExecution(view: ExecutionView, labels: ReadonlyMap<string, string>, deps: ExecutionActionDeps, handlers: ExecutionActionHandlers): Promise<ExecutionActionResult> {
  const plan = rerunPlanOf(view, labels);

  if (plan.kind === "refused") {
    await deps.notify(plan.reason);

    return NOTHING;
  }

  const chosen = await deps.choose({ title: `Re-run ${view.id}`, message: rerunMessage(view, plan), confirmLabel: "Re-run", groups: rerunGroups(plan) });

  if (chosen === null) {
    return NOTHING;
  }

  const outcome = await deps.rerun(view.id, rerunNodeIds(plan, chosen), isStartOver(chosen));

  if (!outcome.ok) {
    return { problem: outcome.error, executionId: null };
  }

  await handlers.onRerun();

  return NOTHING;
}

export async function startExecutionOver(view: ExecutionView, labels: ReadonlyMap<string, string>, deps: ExecutionActionDeps, handlers: ExecutionActionHandlers): Promise<ExecutionActionResult> {
  const isRunning = view.status === "running";
  const isConfirmed = await deps.confirm({ title: `Start ${view.id} over`, message: startOverMessage(view, labels), confirmLabel: "Start over", isDanger: isRunning });

  if (!isConfirmed) {
    return NOTHING;
  }

  const outcome = await deps.startOver(view.id, isRunning);

  if (!outcome.ok) {
    return { problem: outcome.error, executionId: null };
  }

  await tellWarnings(outcome.value.warnings, deps);
  await handlers.onStartedOver(outcome.value.executionId);

  return { problem: null, executionId: outcome.value.executionId };
}

// What the start over could not do afterwards (a runner that didn't stop a step), one line each.
async function tellWarnings(warnings: readonly string[], deps: ExecutionActionDeps): Promise<void> {
  if (warnings.length > 0) {
    await deps.notify(warnings.join("\n"));
  }
}
