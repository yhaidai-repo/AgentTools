import type { BugText } from "@powerloom/core/src/models/BugText";
import type { PbiKind } from "./PbiKind";
import type { TaskText } from "./TaskText";
import type { WorkKind } from "./WorkKind";

// What New PBI's two forms share: which one is shown, and what was typed that the other starts from.
export interface NewItemDraft {
  isTask: boolean;
  /** The work item form's kind, kept while the task form is shown. */
  workKind: WorkKind;
  onKind: (kind: PbiKind) => void;
  /** The work item form's title and description; the task form shares the title. */
  text: TaskText;
  onText: (text: TaskText) => void;
  bug: BugText;
  onBug: (bug: BugText) => void;
  taskText: TaskText;
  onTaskText: (text: TaskText) => void;
}
