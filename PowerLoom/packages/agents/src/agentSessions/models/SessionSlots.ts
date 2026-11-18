import type { SessionSlot } from "./SessionSlot";

// The runner's parallel runs (Settings → Agents → Parallel runs): an agent session takes a free one or is told there is none.
export interface SessionSlots {
  takeSlot(): Promise<SessionSlot | null>;
}
