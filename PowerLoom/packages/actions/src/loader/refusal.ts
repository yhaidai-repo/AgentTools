import type { BuildFailure } from "./models/BuildFailure";

// What a check of the action's own files refuses stays refused until they change.
export function refusal(problem: string | null): BuildFailure | null {
  return problem === null ? null : { ok: false, error: problem, lasting: true };
}
