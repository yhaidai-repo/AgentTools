/** True on the render where an action that was running has ended, whatever its outcome (an answer, or a throw that left no answer). */
export function hasJustFinished(wasPending: boolean, isPending: boolean): boolean {
  return wasPending && !isPending;
}
