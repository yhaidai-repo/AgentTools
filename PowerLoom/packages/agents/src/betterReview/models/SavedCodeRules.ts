// What publishing a run's rules came to: each draft's rule id (null where the API wrote nothing), whether every rule is in the vault's
// notes, and why not when it isn't.
export interface SavedCodeRules {
  ids: (string | null)[];
  saved: boolean;
  problem: string | null;
}
