import type { TaskGroup } from "./TaskGroup";

// One entry of the Tasks page's list, named by what to load: an execution's block or a task no flow touched.
export interface TaskEntryRef {
  kind: "execution" | "task";
  id: string;
  /** The group the All tab lists it under. */
  group: TaskGroup;
}
