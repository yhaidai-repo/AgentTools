import type { StepTargetCard } from "../models/StepTargetCard";

// Whether every step of the task has a control (or a link), so saving them all finishes the task.
export function hasControlForEveryStep(cards: (StepTargetCard | null)[]): boolean {
  return cards.length > 0 && cards.every((card) => card !== null);
}
