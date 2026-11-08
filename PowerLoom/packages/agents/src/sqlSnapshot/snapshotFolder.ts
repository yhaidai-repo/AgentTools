// Where a snapshot of the named manifest goes inside the vault: a hidden folder (Obsidian skips it) with one subfolder per
// export, named by its UTC time so they sort and the cleanup job can age them.
export const SNAPSHOT_ROOT = ".sql-snapshots";

export function snapshotFolder(name: string, createdAt: Date): string {
  const stamp = createdAt.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

  return `${SNAPSHOT_ROOT}/${name}/${stamp}`;
}
