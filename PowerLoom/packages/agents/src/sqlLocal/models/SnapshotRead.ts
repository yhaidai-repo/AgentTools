import type { TarEntry } from "./TarEntry";

// A snapshot folder read from the vault, as the files to send, or what is wrong with it.
export type SnapshotRead = { ok: true; folder: string; entries: TarEntry[] } | { ok: false; message: string };
