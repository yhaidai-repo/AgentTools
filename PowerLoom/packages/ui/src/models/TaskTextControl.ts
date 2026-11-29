import type { TaskText } from "./TaskText";

// A caller's hold on a task form's title and description.
export interface TaskTextControl {
  value: TaskText;
  onChange: (value: TaskText) => void;
}
