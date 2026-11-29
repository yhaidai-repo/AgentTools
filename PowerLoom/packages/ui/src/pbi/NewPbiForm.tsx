"use client";

import { TASK_TYPE } from "@powerloom/core/src/pbiTypes";
import { Breadcrumbs } from "../components/Breadcrumbs";
import type { NewPbiFormProps } from "../models/NewPbiFormProps";
import { TaskForm } from "../tasks/TaskForm";
import { KindPanel } from "./KindPanel";
import { PbiForm } from "./PbiForm";
import { useNewItemDraft } from "./useNewItemDraft";

const TITLE = "New item";

// New item, the same in Management and in Flow (user decision 2026-11-29): a PBI or a bug is the work item form; Task is
// the agent task form, so a task is created one way everywhere. One title, breadcrumb and footer for all three, since the
// Item pills choose between them. The form not chosen only hides, so switching back finds what was typed, chosen and attached.
// The app's own part under the Item pills (Flow's Flow select) has a fixed place in the task form's first column.
export function NewPbiForm({ task, taskKey, taskIntro, listCrumb, startsAsTask = false, ...pbi }: NewPbiFormProps) {
  const draft = useNewItemDraft(startsAsTask);

  return (
    <>
      <Breadcrumbs crumbs={[listCrumb, { label: TITLE }]} />
      <h1>{TITLE}</h1>
      <div hidden={draft.isTask}>
        <PbiForm {...pbi} kind={draft.workKind} onKind={draft.onKind} text={draft.text} onText={draft.onText} bug={draft.bug} onBug={draft.onBug} />
      </div>
      <div hidden={!draft.isTask}>
        <TaskForm key={taskKey} {...task} searchPbi={pbi.searchParent} text={{ value: draft.taskText, onChange: draft.onTaskText }} topPanel={<><KindPanel kind={TASK_TYPE} onKind={draft.onKind} />{taskIntro}</>} />
      </div>
    </>
  );
}
