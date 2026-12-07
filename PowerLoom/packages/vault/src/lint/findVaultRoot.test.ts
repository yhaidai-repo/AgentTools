import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { findVaultRoot } from "./findVaultRoot";

describe("findVaultRoot", () => {
  it("finds the nearest folder with POWERLOOM.md", async () => {
    const root = await mkdtemp(join(tmpdir(), "vault-root-"));
    const feature = join(root, "shop", "orders");

    await mkdir(feature, { recursive: true });
    await writeFile(join(root, "POWERLOOM.md"), "# PowerLoom tools");

    assert.equal(findVaultRoot(feature), root);
  });

  it("does not take a code repo with only AGENTS.md for a vault", async () => {
    const repo = await mkdtemp(join(tmpdir(), "code-repo-"));
    const docs = join(repo, "docs");

    await mkdir(docs, { recursive: true });
    await writeFile(join(repo, "AGENTS.md"), "# Repo rules");

    assert.equal(findVaultRoot(docs), null);
  });
});
