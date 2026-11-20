// The docs vault as the tech-writer may change it; the runner provides it (reads path-guarded here, writes through PowerLoom's note endpoints, never draft/ or root files).
export interface DocsVault {
  readNote(path: string): Promise<string | null>;
  writeNote(path: string, content: string): Promise<void>;
  /** A new file only: one that exists with other text is refused, so an export never overwrites an earlier one. */
  createNote(path: string, content: string): Promise<void>;
  /** Into the vault's .trash/, restorable. */
  trashNote(path: string): Promise<void>;
  /** For good; PowerLoom refuses anything outside draft/. */
  deleteDraft(path: string): Promise<void>;
}
