import type { ConfirmOptions } from "@powerloom/ui";

// The one question every Cancel execution asks (the page and the card's menu): the buttons are "Keep" and "Cancel execution".
export function cancelExecutionOptions(executionId: string): ConfirmOptions {
  return {
    title: `Cancel execution ${executionId}?`,
    message: "Its waiting tasks are cancelled and its running ones are stopped.",
    confirmLabel: "Cancel execution",
    cancelLabel: "Keep",
    isDanger: true,
  };
}
