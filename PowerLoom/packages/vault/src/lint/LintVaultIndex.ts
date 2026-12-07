import { posix } from "node:path";
import type { ScannedNote } from "../models/ScannedNote";
import { VaultIndex } from "../review/VaultIndex";
import { linkKey } from "../review/wikiLinks";
import { noteName } from "./notePlaces";

// What the checks ask about the rest of the vault. It can be laid over with notes not saved yet.
export class LintVaultIndex {
  private readonly files: VaultIndex;

  constructor(
    private readonly notes: ScannedNote[],
    private readonly otherFiles: string[],
    private readonly folders: string[],
    private readonly contents: ReadonlyMap<string, string> = new Map(),
  ) {
    this.files = new VaultIndex("", notes, otherFiles, []);
  }

  /** The file a link target points to, as Obsidian resolves it; null when there is none. */
  resolve(target: string): string | null {
    return this.files.resolve(target);
  }

  hasFolder(target: string): boolean {
    const key = linkKey(target).replace(/\/+$/, "");

    return key !== "" && this.folders.some((folder) => `/${folder.toLowerCase()}`.endsWith(`/${key}`));
  }

  content(path: string): string | null {
    return this.contents.get(path) ?? this.files.note(path)?.content ?? null;
  }

  /** Every note with this file name, wherever it is. */
  notesNamed(name: string): string[] {
    return this.notes.filter((note) => note.name.toLowerCase() === name.toLowerCase()).map((note) => note.path);
  }

  withNote(path: string, content: string): LintVaultIndex {
    const existing = this.notes.find((note) => linkKey(note.path) === linkKey(path));

    if (existing) {
      return new LintVaultIndex(this.notes, this.otherFiles, this.folders, new Map(this.contents).set(existing.path, content));
    }

    const added = { path, name: noteName(path), title: noteName(path), mtime: new Date(0), content };

    return new LintVaultIndex([...this.notes, added], this.otherFiles, [...this.folders, ...ancestorsOf(path)], this.contents);
  }

  withoutNote(path: string): LintVaultIndex {
    const kept = this.notes.filter((note) => linkKey(note.path) !== linkKey(path));

    return new LintVaultIndex(kept, this.otherFiles, this.folders, this.contents);
  }
}

function ancestorsOf(path: string): string[] {
  const parts = posix.dirname(path).split("/").filter((part) => part !== ".");

  return parts.map((_, index) => parts.slice(0, index + 1).join("/"));
}
