import { bugDescription } from "@powerloom/core/src/bugDescription";
import type { BugText } from "@powerloom/core/src/models/BugText";
import { BACKLOG_ITEM_TYPE, BUG_TYPE, TASK_TYPE } from "@powerloom/core/src/pbiTypes";
import { useState } from "react";
import type { NewItemDraft } from "../models/NewItemDraft";
import type { PbiKind } from "../models/PbiKind";
import type { TaskText } from "../models/TaskText";
import type { WorkKind } from "../models/WorkKind";

const NO_BUG: BugText = { reproSteps: "", expectedResult: "", actualResult: "" };

// The task's description starts from the work item last shown: a bug's headed sections when it says something, else the
// PBI description, which edits on the task form then change too. Edits to a bug's sections stay the task's own, as they
// can't be split back into the bug's fields.
export function useNewItemDraft(startsAsTask = false): NewItemDraft {
  const [isTask, setIsTask] = useState(startsAsTask);
  const [workKind, setWorkKind] = useState<WorkKind>(BACKLOG_ITEM_TYPE);
  const [text, setText] = useState<TaskText>({ title: "", description: "" });
  const [bug, setBug] = useState<BugText>(NO_BUG);
  const [ownDescription, setOwnDescription] = useState<string | null>(null);
  const bugSections = workKind === BUG_TYPE ? bugDescription(bug) : null;
  const taskText = { title: text.title, description: ownDescription ?? bugSections ?? text.description };

  function onKind(kind: PbiKind) {
    setIsTask(kind === TASK_TYPE);

    if (kind !== TASK_TYPE) {
      setWorkKind(kind);
    }
  }

  function onTaskText(next: TaskText) {
    if (ownDescription === null && bugSections === null) {
      setText(next);

      return;
    }

    setText({ ...text, title: next.title });

    if (next.description !== taskText.description) {
      setOwnDescription(next.description);
    }
  }

  return { isTask, workKind, onKind, text, onText: setText, bug, onBug: setBug, taskText, onTaskText };
}
