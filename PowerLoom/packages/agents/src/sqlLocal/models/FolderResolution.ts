// Which vault folder a snapshot input names, or why it names none.
export type FolderResolution = { ok: true; folder: string } | { ok: false; message: string };
