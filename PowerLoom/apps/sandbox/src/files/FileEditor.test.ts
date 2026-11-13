import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { FileStore } from "../models/FileStore";
import { FileEditor } from "./FileEditor";

const WORKTREE = "/repo-cache/.worktrees/cache/repo/branch";

class MemoryStore implements FileStore {
  readonly files = new Map<string, string>();
  readOnlyFolders: string[] = [];

  async read(path: string): Promise<string | null> {
    return this.files.get(path) ?? null;
  }

  async write(path: string, content: string): Promise<void> {
    if (this.readOnlyFolders.some((folder) => path.startsWith(`${folder}/`))) {
      throw new Error(`Could not write ${path}: Read-only file system`);
    }

    this.files.set(path, content);
  }

  async remove(path: string): Promise<void> {
    this.files.delete(path);
  }
}

describe("the file editor on a run's worktree", () => {
  let store: MemoryStore;
  let editor: FileEditor;

  beforeEach(() => {
    store = new MemoryStore();
    editor = new FileEditor(store, ["/workspace", WORKTREE]);
  });

  it("reads a file of the worktree numbered by line, from an offset", async () => {
    store.files.set(`${WORKTREE}/a.txt`, "one\ntwo\nthree\n");

    const all = await editor.read({ path: `${WORKTREE}/a.txt` });
    const part = await editor.read({ path: `${WORKTREE}/a.txt`, offset: 2, limit: 1 });

    assert.deepEqual(all, { ok: true, value: { path: `${WORKTREE}/a.txt`, text: "1\tone\n2\ttwo\n3\tthree", totalLines: 3 } });
    assert.deepEqual(part, { ok: true, value: { path: `${WORKTREE}/a.txt`, text: "2\ttwo", totalLines: 3 } });
  });

  it("says so for a missing file, an empty file and a start past the end", async () => {
    store.files.set(`${WORKTREE}/empty.txt`, "");
    store.files.set(`${WORKTREE}/short.txt`, "a\n");

    assert.deepEqual(await editor.read({ path: `${WORKTREE}/missing.txt` }), { ok: false, reason: `${WORKTREE}/missing.txt doesn't exist` });
    assert.match(JSON.stringify(await editor.read({ path: `${WORKTREE}/empty.txt` })), /the file is empty/);
    assert.match(JSON.stringify(await editor.read({ path: `${WORKTREE}/short.txt`, offset: 9 })), /no lines from line 9; the file has 1/);
  });

  it("cuts a long line and a long result, and says where to go on", async () => {
    store.files.set(`${WORKTREE}/wide.txt`, `${"x".repeat(3000)}\n`);
    store.files.set(`${WORKTREE}/long.txt`, Array.from({ length: 5000 }, (_, index) => `line ${index} ${"y".repeat(60)}`).join("\n"));

    const wide = await editor.read({ path: `${WORKTREE}/wide.txt` });
    const long = await editor.read({ path: `${WORKTREE}/long.txt`, limit: 5000 });

    assert.ok(wide.ok && wide.value.text.includes("[1000 characters cut]"));
    assert.ok(long.ok && long.value.text.length < 130_000 && /more lines follow: read again from line \d+\]$/.test(long.value.text));
  });

  it("refuses a path outside /workspace and the worktree; what a link inside leads to is decided in the container, by what the sandbox user can read", async () => {
    const outside = await editor.read({ path: "/etc/passwd" });
    const climbing = await editor.read({ path: `${WORKTREE}/../other/x` });

    assert.equal(outside.ok, false);
    assert.equal(climbing.ok, false);
  });

  it("answers a write the container refuses (a read-only mount) as a reason, not as a failure of the service", async () => {
    store.readOnlyFolders = [`${WORKTREE}/.claude`];
    store.files.set(`${WORKTREE}/.claude/settings.json`, "{}");

    const written = await editor.writeFile({ path: `${WORKTREE}/.claude/x.json`, content: "{}" });
    const edited = await editor.edit({ path: `${WORKTREE}/.claude/settings.json`, oldString: "{}", newString: "{ }", replaceAll: false });

    assert.deepEqual(written, { ok: false, reason: `Could not write ${WORKTREE}/.claude/x.json: Read-only file system` });
    assert.deepEqual(edited, { ok: false, reason: `Could not write ${WORKTREE}/.claude/settings.json: Read-only file system` });
  });

  it("keeps the edit and write behaviour the sandbox tools have", async () => {
    store.files.set(`${WORKTREE}/a.txt`, "x y x");

    assert.equal((await editor.edit({ path: "a.txt", oldString: "y", newString: "z", replaceAll: false })).ok, false);
    assert.equal((await editor.edit({ path: `${WORKTREE}/a.txt`, oldString: "x", newString: "w", replaceAll: false })).ok, false);
    assert.equal((await editor.edit({ path: `${WORKTREE}/a.txt`, oldString: "x", newString: "w", replaceAll: true })).ok, true);
    assert.equal(store.files.get(`${WORKTREE}/a.txt`), "w y w");
    assert.deepEqual(await editor.writeFile({ path: `${WORKTREE}/b/c.txt`, content: "ab" }), { ok: true, value: { path: `${WORKTREE}/b/c.txt`, bytes: 2 } });
  });
});
