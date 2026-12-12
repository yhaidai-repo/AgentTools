// What a person's saved control writes into a human task's answers, and when the saves are enough to close it. Imports
// nothing, so the client forms read it too.

const DONE_PREFIX = "Done in PowerLoom: ";

// The answer a step gets when its control was saved: what the save said changed.
export function doneInPowerLoom(message: string): string {
  return `${DONE_PREFIX}${message}`;
}

// Whether every step of the task has a saved answer, so saving the last control finishes the task (user decision 2026-12-13).
export function isEveryStepSaved(stepCount: number, saved: Record<number, string>): boolean {
  return stepCount > 0 && Array.from({ length: stepCount }, (_, index) => saved[index] !== undefined).every(Boolean);
}

// The saved answers as lines in the free comment of a task with an answer form, one per step, each added once.
export function withSavedLines(comment: string, saved: Record<number, string>): string {
  const lines = Object.entries(saved).map(([index, answer]) => `Step ${Number(index) + 1}: ${answer}`);
  const missing = lines.filter((line) => !comment.includes(line));

  return [comment.trimEnd(), ...missing].filter((part) => part !== "").join("\n");
}
