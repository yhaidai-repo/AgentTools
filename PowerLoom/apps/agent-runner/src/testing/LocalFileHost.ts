import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import type { FileHost, FileResult } from "@agenttools/runtime";

/** A file host over a folder of this machine, for a test that probes the Codex CLI and needs the tools to read real files; the production file host is the sandbox's. */
export class LocalFileHost implements FileHost {
  constructor(private readonly root: string) {}

  async read(path: string, window: { offset?: number; limit?: number }): Promise<FileResult> {
    const lines = (await readFile(this.inside(path), "utf8")).split(/\r?\n/);
    const first = window.offset ?? 1;

    return { ok: true, text: lines.slice(first - 1, window.limit === undefined ? undefined : first - 1 + window.limit).map((line, index) => `${first + index}\t${line}`).join("\n") };
  }

  async edit(path: string, edit: { oldString: string; newString: string; replaceAll: boolean }): Promise<FileResult> {
    const file = this.inside(path);
    const text = await readFile(file, "utf8");

    await writeFile(file, edit.replaceAll ? text.split(edit.oldString).join(edit.newString) : text.replace(edit.oldString, () => edit.newString));

    return { ok: true, text: `Edited ${path}.` };
  }

  async write(path: string, content: string): Promise<FileResult> {
    const file = this.inside(path);

    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);

    return { ok: true, text: `Wrote ${path} (${content.length} bytes).` };
  }

  private inside(path: string): string {
    const file = resolve(path);

    if (file !== this.root && !file.startsWith(this.root + sep)) {
      throw new Error(`${path} is outside the folder`);
    }

    return file;
  }
}
