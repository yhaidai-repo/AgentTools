import { containedPath, frontmatterBlock, noteTitle } from "@powerloom/vault";
import type { Dirent } from "node:fs";
import { lstat, readFile, readdir, stat } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import type { PowerLoomNote } from "../models/PowerLoomNote";
import type { VaultNote } from "../models/VaultNote";

// Folders VaultUsage never tracks (its config's excludeFolders), so they aren't notes here either.
const HIDDEN_FOLDERS = [".obsidian", ".usage", ".trash"];
// Git's own folder holds no notes and can be large, so it is never opened.
const SKIPPED_FOLDERS = [".git", ...HIDDEN_FOLDERS];
// Notes are read this many at a time, so one listing never opens every file at once.
const READ_BATCH = 16;
// Title and authors by file, mtime and size: a note is read again only after it changed.
const MOST_CACHED_NOTES = 5000;

const textCache = new Map<string, Omit<VaultNote, "path">>();
const POWERLOOM_AUTHOR = /^PowerLoom tech-writer \((RUN-(\d+)), (\d{4}-\d{2}-\d{2})\)$/;

export async function listVaultNotes(root: string): Promise<VaultNote[]> {
  const paths = (await notePaths(root, root)).sort();
  const notes: VaultNote[] = [];

  for (let start = 0; start < paths.length; start += READ_BATCH) {
    notes.push(...(await readBatch(root, paths.slice(start, start + READ_BATCH))));
  }

  return notes;
}

// The tech-writer's notes changed since the period's start (user decision 2026-10-02: the page lists only those, and the
// period applies), newest change first. The stamp has a day, so a note changed on the start day counts.
export function notesWrittenByPowerLoom(notes: VaultNote[], since: Date): PowerLoomNote[] {
  const sinceDay = since.toISOString().slice(0, 10);

  const written = notes.map((note) => ({ note, match: note.authors.map((author) => POWERLOOM_AUTHOR.exec(author)).find(Boolean) })).filter((entry) => entry.match);

  return written
    .map(({ note, match }): PowerLoomNote => ({ path: note.path, title: note.title, runId: Number(match![2]), date: match![3], action: null, createdByRunId: null }))
    .filter((note) => note.date >= sinceDay)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.runId ?? 0) - (a.runId ?? 0));
}

async function notePaths(root: string, folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true });
  const files = entries.filter(isNoteEntry).map((entry) => relativePath(root, join(folder, entry.name)));
  const nested: string[] = [];

  for (const entry of entries.filter(isWalkedFolder)) {
    nested.push(...(await notePaths(root, join(folder, entry.name))));
  }

  return [...files, ...nested];
}

function isNoteEntry(entry: Dirent): boolean {
  return entry.name.endsWith(".md") && (entry.isFile() || entry.isSymbolicLink());
}

function isWalkedFolder(entry: Dirent): boolean {
  return entry.isDirectory() && !SKIPPED_FOLDERS.includes(entry.name);
}

function relativePath(root: string, file: string): string {
  return relative(root, file).replaceAll("\\", "/");
}

async function readBatch(root: string, paths: string[]): Promise<VaultNote[]> {
  const notes = await Promise.all(paths.map((path) => readNote(root, path)));

  return notes.filter((note): note is VaultNote => note !== null);
}

async function readNote(root: string, path: string): Promise<VaultNote | null> {
  const safe = await readablePath(root, join(root, path));

  return safe ? { path, ...(await cachedText(safe)) } : null;
}

// A regular file is read where it lies; a link is read only when its target stays inside the vault.
async function readablePath(root: string, file: string): Promise<string | null> {
  const info = await lstat(file).catch(() => null);

  if (!info) {
    return null;
  }

  return info.isSymbolicLink() ? containedPath(root, file) : file;
}

async function cachedText(file: string): Promise<Omit<VaultNote, "path">> {
  const { mtimeMs, size } = await stat(file);
  const key = `${file}:${mtimeMs}:${size}`;
  const cached = textCache.get(key);

  if (cached) {
    return cached;
  }

  const text = await readNoteText(file);
  remember(key, text);

  return text;
}

function remember(key: string, text: Omit<VaultNote, "path">): void {
  if (textCache.size >= MOST_CACHED_NOTES) {
    textCache.delete(textCache.keys().next().value as string);
  }

  textCache.set(key, text);
}

async function readNoteText(file: string): Promise<Omit<VaultNote, "path">> {
  const text = await readFile(file, "utf8");

  return { title: noteTitle(text) ?? basename(file, ".md"), authors: authorsOf(text) };
}

// `authors: ["Claude Code (chat, 2026-10-02)", "PowerLoom tech-writer (RUN-36, 2026-10-02)"]`, the vault rules' format.
function authorsOf(text: string): string[] {
  const line = /^authors:\s*(\[.*\])\s*$/m.exec(frontmatterBlock(text))?.[1];

  if (!line) {
    return [];
  }

  try {
    return (JSON.parse(line) as unknown[]).map(String);
  } catch {
    return [];
  }
}
