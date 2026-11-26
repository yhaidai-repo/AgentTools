import type { CreatedTask } from "./CreatedTask";
import type { NodeTaskSlot } from "./NodeTaskSlot";

/** What an orchestrated flow says about a task for one of its workers before it is noted. */
export interface WorkerCallGuard {
  /** Runs one task call's checks and note after the earlier ones are done. */
  inTurn<T>(call: () => Promise<T>): Promise<T>;
  /** Why it must not be made now, or null. `noted`: what the run noted before. */
  taskRefusalOf(task: CreatedTask, noted: readonly CreatedTask[]): Promise<string | null>;
  /** The worker's node when a call for it can join its one open task; null when the call makes a task of its own. */
  nodeTaskSlotOf(task: CreatedTask): Promise<NodeTaskSlot | null>;
}
