/** Runs the steps in turn and stops at the first that answers a problem (a text); null when none does. Written without a loop so each step stays one call. */
export async function firstProblem(steps: Array<() => Promise<string | null>>, index = 0): Promise<string | null> {
  return index >= steps.length ? null : (await steps[index]()) ?? firstProblem(steps, index + 1);
}
