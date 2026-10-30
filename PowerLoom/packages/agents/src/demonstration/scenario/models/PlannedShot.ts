import type { PlannedFrame } from "./PlannedFrame";

// A screenshot the renderer takes and the frames drawn on it: before a step, while typing, or the final state.
export interface PlannedShot {
  step: number | null;
  moment: "before" | "typing" | "final";
  frames: PlannedFrame[];
}
