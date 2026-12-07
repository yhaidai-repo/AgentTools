export interface StagedFile {
  /** Relative to the vault root. */
  path: string;
  /** Where HEAD has it: differs from `path` for a rename. */
  previousPath: string;
}
