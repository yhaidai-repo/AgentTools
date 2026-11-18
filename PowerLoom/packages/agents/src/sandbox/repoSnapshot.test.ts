import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { snapshotOf, workspaceSnapshot } from "./repoSnapshot";
import { tarMembersOf as filesOf } from "./tarMembersOf";

// A worktree with every folder the snapshot leaves out, at the root and nested.
const root = mkdtempSync(join(tmpdir(), "repo-snapshot-"));
const worktree = folderWith(join(root, "worktree"), [".git", ".planning/PLAN.md", ".claude/settings.json", "node_modules/x/index.js", "src/App.cs", "src/node_modules/kept.js", "docs/.planning/kept.md"]);
const cacheRoot = join(root, "cache");

folderWith(join(cacheRoot, "orders-api"), [".git/HEAD", ".planning/kept.md", "src/Cached.cs"]);

function folderWith(folder: string, files: string[]): string {
  for (const file of files) {
    mkdirSync(join(folder, file, ".."), { recursive: true });
    writeFileSync(join(folder, file), file);
  }

  return folder;
}

describe("snapshotOf", () => {
  it("copies the run's worktree for its repo with its .planning and .claude, without .git and node_modules at the root", async () => {
    const files = await filesOf((await snapshotOf(cacheRoot, { repo: "orders-api", path: worktree }, "orders-api")).tar);

    assert.deepEqual(files, [".claude/settings.json", ".planning/PLAN.md", "docs/.planning/kept.md", "src/App.cs", "src/node_modules/kept.js"]);
  });

  it("copies the cached checkout without .git when the run has no worktree", async () => {
    const files = await filesOf((await snapshotOf(cacheRoot, null, "orders-api")).tar);

    assert.deepEqual(files, [".planning/kept.md", "src/Cached.cs"]);
  });

  it("copies the cached checkout for a repo that isn't the worktree's", async () => {
    const files = await filesOf((await snapshotOf(cacheRoot, { repo: "billing", path: worktree }, "orders-api")).tar);

    assert.deepEqual(files, [".planning/kept.md", "src/Cached.cs"]);
  });

  it("sends an empty archive for a worktree with nothing but excluded folders", async () => {
    const files = await filesOf((await snapshotOf(cacheRoot, { repo: "orders-api", path: folderWith(join(root, "bare"), [".git"]) }, "orders-api")).tar);

    assert.deepEqual(files, []);
  });
});

describe("workspaceSnapshot", () => {
  it("takes a repo from the folder it is told, the others from the cache, all side by side", async () => {
    const mergeBase = join(root, "merge-base");

    folderWith(join(mergeBase, "orders-api"), [".git", "src/Base.cs"]);
    folderWith(join(cacheRoot, "shared"), [".git/HEAD", "Shared.cs"]);

    const files = await filesOf(await workspaceSnapshot(cacheRoot, ["orders-api", "shared"], { "orders-api": mergeBase }));

    assert.deepEqual(files, ["orders-api/src/Base.cs", "shared/Shared.cs"]);
  });

  it("is the cache for every repo when none is named", async () => {
    folderWith(join(cacheRoot, "shared"), [".git/HEAD", "Shared.cs"]);

    const files = await filesOf(await workspaceSnapshot(cacheRoot, ["orders-api", "shared"]));

    assert.deepEqual(files, ["orders-api/.planning/kept.md", "orders-api/src/Cached.cs", "shared/Shared.cs"]);
  });
});
