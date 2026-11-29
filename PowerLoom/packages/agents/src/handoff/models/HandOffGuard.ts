import type { CreatedTask } from "../../taskCreation/models/CreatedTask";

/** What the run's writers say about a hand_off before it is noted, given the tasks noted before it: why it must not be made, or null. */
export type HandOffGuard = (task: CreatedTask, earlier: readonly CreatedTask[]) => string | null;
