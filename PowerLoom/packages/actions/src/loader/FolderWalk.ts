import type { Dir } from "node:fs";
import { lstat, opendir } from "node:fs/promises";
import { join } from "node:path";
import type { Outcome } from "@powerloom/action-sdk/protocol";
import { LINKED_ACTION_FOLDER, MAX_ACTION_BYTES, MAX_ACTION_FILES, MAX_ACTION_FOLDERS } from "./constants";
import type { ListedFile } from "./models/ListedFile";

const TOO_LARGE = `An action's folder holds at most ${MAX_ACTION_FILES} files, in at most ${MAX_ACTION_FOLDERS} folders, and ${MAX_ACTION_BYTES} bytes.`;

// Lists a folder's files without ever following a link or a junction, and stops at the first limit it reaches.
export class FolderWalk {
  private readonly found: ListedFile[] = [];
  private folders = 0;
  private bytes = 0;

  constructor(private readonly root: string) {}

  /** The folder's files in path order, or why it can't be an action's. */
  async files(): Promise<Outcome<ListedFile[]>> {
    const problem = await this.take("");

    if (problem !== null) {
      return { ok: false, error: problem };
    }

    return { ok: true, value: this.found.sort((first, second) => (first.path < second.path ? -1 : 1)) };
  }

  private async take(path: string): Promise<string | null> {
    const stats = await lstat(join(this.root, path));

    if (stats.isDirectory()) {
      return this.takeFolder(path);
    }

    if (path === "") {
      return LINKED_ACTION_FOLDER;
    }

    if (!stats.isFile()) {
      return `"${path}" is a link or a special file: an action's folder holds plain files only.`;
    }

    return this.takeFile({ path, size: stats.size });
  }

  private async takeFolder(path: string): Promise<string | null> {
    this.folders += 1;

    // The action's own folder is not one of those inside it.
    if (this.folders > MAX_ACTION_FOLDERS + 1) {
      return TOO_LARGE;
    }

    const folder = await opendir(join(this.root, path));

    try {
      return await this.takeEntries(folder, path);
    } finally {
      await folder.close();
    }
  }

  private async takeEntries(folder: Dir, path: string): Promise<string | null> {
    let entry = await folder.read();
    let problem: string | null = null;

    while (entry !== null && problem === null) {
      problem = await this.take(path === "" ? entry.name : `${path}/${entry.name}`);
      entry = await folder.read();
    }

    return problem;
  }

  private takeFile(file: ListedFile): string | null {
    this.found.push(file);
    this.bytes += file.size;

    return this.found.length > MAX_ACTION_FILES || this.bytes > MAX_ACTION_BYTES ? TOO_LARGE : null;
  }
}
