import type { FlowWorkerTarget } from "@powerloom/core/src/models/FlowWorkerTarget";
import type { ConfirmOptions } from "@powerloom/ui";

const AFTERWARDS: Record<FlowWorkerTarget["kind"], string> = {
  session: "Only this worker stops and keeps what it has; the run that asked it carries on.",
  task: "A run in progress stops and keeps what it has; the task is closed as cancelled. The execution goes on, and the agent that waits for it is told.",
};

// The question before one worker of an execution is cancelled.
export function cancelWorkerOptions(label: string, kind: FlowWorkerTarget["kind"]): ConfirmOptions {
  return {
    title: `Cancel ${label}?`,
    message: AFTERWARDS[kind],
    confirmLabel: "Cancel worker",
    cancelLabel: "Keep",
    isDanger: true,
  };
}
