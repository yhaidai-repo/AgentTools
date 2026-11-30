/** Said next to the Repositories chips when this rule chose for the person. */
export const ONLY_REPO_NOTE = "Your only enabled repository is chosen for you; switch it off to work without it.";

// A new PBI or task starts with the vault's only enabled repository chosen, since planning and research can't clone
// without one; with several, which ones fit the work is the person's call, so none is chosen.
export function defaultRepoChoice(enabled: readonly string[]): string[] {
  return enabled.length === 1 ? [...enabled] : [];
}
