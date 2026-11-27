export interface TestAction {
  /** Fields that replace the valid manifest's; a field set to undefined is left out. */
  manifest?: Record<string, unknown>;
  /** Files besides `action.json`, by path; `main.ts` is the echo action when left out. */
  files?: Record<string, string>;
}
