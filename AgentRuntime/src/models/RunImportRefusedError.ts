/** The runner looked at a run's bundle and would not take the branch (not a plain bundle, not exactly the run's ref, not descending from its base, over the caps,
 *  agent control files in it, or the branch moved meanwhile). Trying the same bundle again gives the same answer, unlike a sandbox that was unreachable. */
export class RunImportRefusedError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "RunImportRefusedError";
  }
}
