"use client";

import { chooseDialog, confirmDialog, noticeDialog } from "@powerloom/ui";
import { useState } from "react";
import { cancelExecutionAction, rerunExecutionAction, startOverExecutionAction } from "@/app/actions";
import { rerunExecution, startExecutionOver } from "@/lib/executionActionRunner";
import type { ExecutionView } from "@/lib/views";
import type { ExecutionActionDeps } from "@/models/ExecutionActionDeps";
import type { ExecutionActionHandlers } from "@/models/ExecutionActionHandlers";
import type { ExecutionActionResult } from "@/models/ExecutionActionResult";
import type { ExecutionActions } from "@/models/ExecutionActions";

// Re-run, Start over and Cancel of one execution, the same on its page and on its card (lib/executionActionRunner.ts asks and runs): the
// refusal of the last one is kept as `problem`. `busy` is on only while a server action runs, whatever happens to it: the window
// before it must find the button enabled, so the focus can go back to it when the window closes.
export function useExecutionActions(view: ExecutionView, labels: ReadonlyMap<string, string>, handlers: ExecutionActionHandlers): ExecutionActions {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const whileBusy = async <T,>(action: () => Promise<T>): Promise<T> => {
    setBusy(true);

    try {
      return await action();
    } finally {
      setBusy(false);
    }
  };

  const deps: ExecutionActionDeps = {
    choose: chooseDialog,
    confirm: confirmDialog,
    notify: noticeDialog,
    rerun: (id, nodeIds, startOver) => whileBusy(() => rerunExecutionAction(id, nodeIds, startOver)),
    startOver: (id, cancelRunning) => whileBusy(() => startOverExecutionAction(id, cancelRunning)),
  };

  const perform = async (action: () => Promise<ExecutionActionResult>) => {
    setProblem((await action()).problem);
  };

  return {
    busy,
    problem,
    rerun: () => perform(() => rerunExecution(view, labels, deps, handlers)),
    startOver: () => perform(() => startExecutionOver(view, labels, deps, handlers)),
    cancel: () => perform(() => cancelExecution(view, handlers, whileBusy)),
  };
}

// The same question as the execution page's Cancel button; the refusal, if any, is the action's problem.
async function cancelExecution(view: ExecutionView, handlers: ExecutionActionHandlers, whileBusy: <T>(action: () => Promise<T>) => Promise<T>): Promise<ExecutionActionResult> {
  const isConfirmed = await confirmDialog({ message: `Cancel execution ${view.id}? Its waiting tasks are cancelled; a running one finishes its run.`, confirmLabel: "Cancel execution", isDanger: true });

  if (!isConfirmed) {
    return { problem: null, executionId: null };
  }

  const outcome = await whileBusy(() => cancelExecutionAction(view.id));

  if (!outcome.ok) {
    return { problem: outcome.error, executionId: null };
  }

  await handlers.onCancelled?.();

  return { problem: null, executionId: null };
}
