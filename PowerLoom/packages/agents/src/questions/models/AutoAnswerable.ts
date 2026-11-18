// What decides whether a question can be answered by the recommended option on an Auto flow.
export interface AutoAnswerable {
  options: readonly string[];
  /** The option the asking agent recommends; null for none. */
  recommended?: string | null;
  /** A question with preset controls is answered through them, never by the recommended option. */
  form?: unknown;
  /** The agent marked the recommendation safe to go on with; without it the question always waits. */
  safeToAssume?: boolean;
  /** The question's own words, screened for risky ones; left out for a question the code wrote itself. */
  text?: string;
}
