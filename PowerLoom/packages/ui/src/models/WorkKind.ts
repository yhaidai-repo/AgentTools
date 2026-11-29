import type { TASK_TYPE } from "@powerloom/core/src/pbiTypes";
import type { PbiKind } from "./PbiKind";

/** The kinds New PBI's own form creates: all but Task, which opens the task form. */
export type WorkKind = Exclude<PbiKind, typeof TASK_TYPE>;
