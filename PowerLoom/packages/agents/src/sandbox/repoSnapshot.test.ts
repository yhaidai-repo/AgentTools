import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { PinnedSource } from "./models/PinnedSource";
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

// A cache whose detached checkout of the pinned commit holds the commit's own files, beside the default branch's in the cache root.
function pinnedSource(events: string[], failCheckout = false): PinnedSource {
  const repo = { name: "orders-api", remoteUrl: "x", defaultBranch: "main" };

  return {
    repo,
    commit: "c".repeat(40),
    dispose: async () => undefined,
    checkout: {
      checkoutCommit: async (_repo, commit, path) => {
        events.push(`checkout ${commit.slice(0, 4)}`);

        if (failCheckout) {
          throw new Error("unknown revision");
        }

        folderWith(path, [".git", "src/Pinned.cs"]);
      },
      removeCheckout: async (_repo, path) => {
        events.push(`remove ${existsSync(path) ? "present" : "gone"}`);
      },
    },
  };
}

describe("snapshotOf of a pinned commit", () => {
  it("copies the pinned commit's files, not the default branch's, and removes the checkout once the archive is read", async () => {
    const events: string[] = [];

    const files = await filesOf((await snapshotOf(cacheRoot, null, "orders-api", pinnedSource(events))).tar);

    assert.deepEqual(files, ["orders-api/src/Pinned.cs"]);
    assert.deepEqual(events, ["checkout cccc", "remove present"]);
  });

  it("removes the checkout when the archive is cancelled without ever being read, and once only", async () => {
    const events: string[] = [];
    const snapshot = await snapshotOf(cacheRoot, null, "orders-api", pinnedSource(events));

    await snapshot.tar.cancel();
    await snapshot.tar.cancel();

    assert.deepEqual(events, ["checkout cccc", "remove present"]);
  });

  it("prefers the run's own worktree for the repo", async () => {
    const events: string[] = [];

    const files = await filesOf((await snapshotOf(cacheRoot, { repo: "orders-api", path: worktree }, "orders-api", pinnedSource(events))).tar);

    assert.deepEqual(files, [".claude/settings.json", ".planning/PLAN.md", "docs/.planning/kept.md", "src/App.cs", "src/node_modules/kept.js"]);
    assert.deepEqual(events, []);
  });

  it("copies the cached checkout for a repo the pin is not of", async () => {
    const events: string[] = [];

    const files = await filesOf((await snapshotOf(cacheRoot, null, "orders-api", { ...pinnedSource(events), repo: { name: "billing", remoteUrl: "x", defaultBranch: "main" } })).tar);

    assert.deepEqual(files, [".planning/kept.md", "src/Cached.cs"]);
    assert.deepEqual(events, []);
  });

  it("removes the checkout and throws when the commit cannot be checked out", async () => {
    const events: string[] = [];

    await assert.rejects(snapshotOf(cacheRoot, null, "orders-api", pinnedSource(events, true)), /unknown revision/);

    assert.deepEqual(events, ["checkout cccc", "remove gone"]);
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
