/** What stays out of a snapshot of uncommitted edits: files over `maxBytes` (never even hashed into the clone), and files the caller calls secrets by their name or
 *  their text (`text` reads the content the snapshot would take). Either keeps its committed version; a new one is left out. */
export interface SnapshotScreen {
  maxBytes: number;
  isSecret(path: string, text: () => Promise<string>): Promise<boolean>;
}
