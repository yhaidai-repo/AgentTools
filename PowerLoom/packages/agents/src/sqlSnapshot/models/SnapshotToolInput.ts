// What a snapshot tool is called with: the Read SQL connection, a database of its server, the manifest's vault path.
export interface SnapshotToolInput {
  connection: string;
  database?: string;
  manifest: string;
}
