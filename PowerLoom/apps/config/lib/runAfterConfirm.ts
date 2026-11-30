import type { ConfirmFn } from "@powerloom/ui";
import type { ConfirmOptions } from "@powerloom/ui";

// The confirm window is a state update of the mounted ConfirmHost: asked inside a transition it can't commit until the
// transition ends, and the transition waits for the answer. So the question is awaited first, outside any transition, and
// `run` (which starts the transition) is called only once it was accepted.
export async function runAfterConfirm(confirm: ConfirmFn, options: ConfirmOptions, run: () => void): Promise<void> {
  if (await confirm(options)) {
    run();
  }
}
