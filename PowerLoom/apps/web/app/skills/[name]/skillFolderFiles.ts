import type { Dirent } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join, posix } from "node:path";
import type { SkillFileView } from "@/app/agents/skills/models/SkillFileView";
import type { SkillFolderFile } from "@/app/agents/skills/models/SkillFolderFile";
import { isTextFile } from "@/lib/skillParts";

// As many as an upload may hold (SkillPackages).
const MAX_LISTED_FILES = 300;
const MAX_VIEWED_BYTES = 512 * 1024;

// The files in a skill's folder, its SKILL.md included.
export async function listSkillFiles(directory: string): Promise<SkillFolderFile[]> {
  const paths = (await filePaths(directory, "")).sort().slice(0, MAX_LISTED_FILES);

  return Promise.all(paths.map(async (path) => ({ path, size: (await stat(join(directory, path))).size })));
}

// Only a listed file opens, so a path taken from the address can't leave the folder.
export async function viewSkillFile(directory: string, files: SkillFolderFile[], path: string): Promise<SkillFileView> {
  const refusal = viewRefusal(files.find((file) => file.path === path));

  if (refusal) {
    return { path, text: null, note: refusal };
  }

  return { path, text: await readFile(join(directory, path), "utf8"), note: null };
}

function viewRefusal(file: SkillFolderFile | undefined): string | null {
  if (!file) {
    return "The skill's folder has no such file.";
  }

  if (!isTextFile(file.path)) {
    return "An image or a PDF isn't shown here.";
  }

  return file.size > MAX_VIEWED_BYTES ? "This file is too large to show here." : null;
}

// Hidden entries (.git, .DS_Store) are no part of a skill, and links aren't followed out of its folder.
async function filePaths(directory: string, folder: string): Promise<string[]> {
  const entries = (await readdir(join(directory, folder), { withFileTypes: true })).filter((entry) => !entry.name.startsWith("."));
  const found = await Promise.all(entries.map((entry) => pathsOf(directory, posix.join(folder, entry.name), entry)));

  return found.flat();
}

async function pathsOf(directory: string, path: string, entry: Dirent): Promise<string[]> {
  if (entry.isDirectory()) {
    return filePaths(directory, path);
  }

  return entry.isFile() ? [path] : [];
}
