"use client";

import { chooseDialog, confirmDialog, noticeDialog } from "@powerloom/ui";
import { useState } from "react";
import { cancelExecutionAction, rerunExecutionAction, startOverExecutionAction } from "@/app/actions";
import { cancelExecution, rerunExecution, startExecutionOver } from "@/lib/executionActionRunner";
import type { ExecutionView } from "@/lib/views";
import type { ExecutionActionDeps } from "@/models/ExecutionActionDeps";
import type { ExecutionActionHandlers } from "@/models/ExecutionActionHandlers";
import type { ExecutionActionResult } from "@/models/ExecutionActionResult";
import type { ExecutionActions } from "@/models/ExecutionActions";

const UNREADABLE = "This execution could not be read.";

/** The execution an action works on: the page's own view, or a read of it when the action starts (a grid line has no steps). */
export type ExecutionSource = ExecutionView | (() => Promise<ExecutionView | null>);

async function viewOf(source: ExecutionSource): Promise<ExecutionView | null> {
  return typeof source === "function" ? source() : source;
}

// Continue, Re-run and Cancel of one execution (named rerun, startOver and cancel here, as in the API), the same on its page and on its card (lib/executionActionRunner.ts asks and runs): the
// refusal of the last one is kept as `problem`. `busy` is on only while a server action runs, whatever happens to it: the window
// before it must find the button enabled, so the focus can go back to it when the window closes.
export function useExecutionActions(source: ExecutionSource, labels: ReadonlyMap<string, string>, handlers: ExecutionActionHandlers): ExecutionActions {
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
    cancel: (id) => whileBusy(() => cancelExecutionAction(id)),
  };

  const perform = async (action: (view: ExecutionView) => Promise<ExecutionActionResult>) => {
    const view = await viewOf(source);

    setProblem(view === null ? UNREADABLE : (await action(view)).problem);
  };

  return {
    busy,
    problem,
    rerun: () => perform((view) => rerunExecution(view, labels, deps, handlers)),
    startOver: () => perform((view) => startExecutionOver(view, labels, deps, handlers)),
    cancel: () => perform((view) => cancelExecution(view, deps, handlers)),
  };
}
