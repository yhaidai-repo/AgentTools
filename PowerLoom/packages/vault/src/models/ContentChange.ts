// One note as it is about to be saved or committed: its path in the vault and its new text.
export interface ContentChange {
  path: string;
  content: string;
  /** The committed note it replaces, when it was renamed. */
  previousPath?: string;
}
