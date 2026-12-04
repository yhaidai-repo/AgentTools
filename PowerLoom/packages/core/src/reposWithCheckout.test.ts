import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { reposWithCheckout } from "./reposWithCheckout";

const repos = [
  { kind: "local" as const, name: "local-repo" },
  { kind: "ado" as const, name: "PVS" },
  { kind: "ado" as const, name: "Unchecked" },
];

describe("the repos a local review can read", () => {
  const roots: string[] = [];

  after(() => Promise.all(roots.map((root) => rm(root, { recursive: true, force: true }))));

  async function mountWith(...folders: string[]): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "repos-with-checkout-"));
    roots.push(root);

    for (const folder of folders) {
      await mkdir(join(root, folder, ".git"), { recursive: true });
    }

    return root;
  }

  it("are the local repositories and the Azure DevOps ones with a checkout folder", async () => {
    const mount = await mountWith("PVS");

    assert.deepEqual((await reposWithCheckout(repos, mount)).map((repo) => repo.name), ["local-repo", "PVS"]);
  });

  it("leave out an Azure DevOps repository whose folder has no git directory", async () => {
    const mount = await mountWith();

    assert.deepEqual((await reposWithCheckout(repos, mount)).map((repo) => repo.name), ["local-repo"]);
  });
});
