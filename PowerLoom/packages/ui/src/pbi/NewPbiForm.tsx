"use client";

import { TASK_TYPE } from "@powerloom/core/src/pbiTypes";
import type { NewPbiFormProps } from "../models/NewPbiFormProps";
import { TaskForm } from "../tasks/TaskForm";
import { KindPanel } from "./KindPanel";
import { PbiForm } from "./PbiForm";
import { useNewItemDraft } from "./useNewItemDraft";

// New PBI, the same in Management and in Flow (user decision 2026-11-29): a PBI or a bug is the work item form; Task is
// the agent task form, so a task is created one way everywhere. The form not chosen only hides, so switching back finds
// what was typed, chosen and attached.
export function NewPbiForm({ task, taskKey, taskIntro, startsAsTask = false, ...pbi }: NewPbiFormProps) {
  const draft = useNewItemDraft(startsAsTask);

  return (
    <>
      <div hidden={draft.isTask}>
        <PbiForm {...pbi} kind={draft.workKind} onKind={draft.onKind} text={draft.text} onText={draft.onText} bug={draft.bug} onBug={draft.onBug} />
      </div>
      <div hidden={!draft.isTask}>
        {taskIntro}
        <TaskForm key={taskKey} {...task} text={{ value: draft.taskText, onChange: draft.onTaskText }} topPanel={<KindPanel kind={TASK_TYPE} onKind={draft.onKind} />} />
      </div>
    </>
  );
}
