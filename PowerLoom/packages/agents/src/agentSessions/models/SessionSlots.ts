import type { ParallelSlotStatus } from "./ParallelSlotStatus";
import type { SessionSlot } from "./SessionSlot";

// The runner's parallel runs (Settings → Agents → Parallel runs): an agent session takes a free one or is told there is none.
export interface SessionSlots {
  takeSlot(): Promise<SessionSlot | null>;
  /** The slots as they are now, read without taking or freeing one. A provider without it can't tell: its capacity is unknown. */
  status?(): Promise<ParallelSlotStatus>;
}
