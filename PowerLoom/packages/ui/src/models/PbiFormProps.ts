import type { BugText } from "@powerloom/core/src/models/BugText";
import type { PbiFormAppProps } from "./PbiFormAppProps";
import type { PbiKind } from "./PbiKind";
import type { TaskText } from "./TaskText";
import type { WorkKind } from "./WorkKind";

export interface PbiFormProps extends PbiFormAppProps {
  kind: WorkKind;
  onKind: (kind: PbiKind) => void;
  /** The title and description, which the task form starts from. */
  text: TaskText;
  onText: (text: TaskText) => void;
  bug: BugText;
  onBug: (bug: BugText) => void;
}
