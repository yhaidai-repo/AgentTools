import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { workItem } from "@powerloom/db";
import type { CatalogRepoRef } from "../repos/agentRepos";
import type { WorkTarget } from "./models/WorkTarget";
import { repoBaseBranch, workBaseBranch } from "./repoBaseBranch";

const PVS: CatalogRepoRef = { catalogName: "PVS", name: "PVS", remoteUrl: "https://example.invalid/pvs", defaultBranch: "main" };
const VAPI: CatalogRepoRef = { catalogName: "VAPI", name: "VAPI", remoteUrl: "https://example.invalid/vapi", defaultBranch: "main" };

// A vault whose pvs project names D:/Projects/PVS with source_branch development, and whose adoa project names a repo without one.
function vault(): string {
  const root = mkdtempSync(join(tmpdir(), "repo-base-vault-"));

  mkdirSync(join(root, "pvs"));
  writeFileSync(join(root, "pvs", "pvs-index.md"), "---\nproject: pvs\nrepo: D:/Projects/PVS\nsource_branch: release/26-7\n---\n# pvs\n");
  mkdirSync(join(root, "adoa"));
  writeFileSync(join(root, "adoa", "adoa-index.md"), "---\nproject: adoa\nrepo: D:/Projects/VAPI (folder api/)\n---\n");

  return root;
}

function remoteWith(branches: string[]) {
  const asked: string[] = [];
  const repoCache = {
    remoteHasBranch: async (repo: CatalogRepoRef, branch: string) => {
      asked.push(`${repo.name} ${branch}`);

      return branches.includes(branch);
    },
  };

  return { repoCache, asked };
}

const pbi = (base: string | null): WorkTarget => ({ kind: "pbi", pbi: { adoId: 41 } as unknown as typeof workItem.$inferSelect, branch: "bugfix/41-fix", base, baseQuestion: null, pullRequests: [] });

describe("the repo's base (steps 4-5 of the skill's Base rule)", () => {
  it("is the source_branch of the vault project whose index names the repo, ignoring case, without asking the remote", async () => {
    const { repoCache, asked } = remoteWith(["development"]);

    assert.equal(await repoBaseBranch({ docsRoot: vault(), repoCache }, { ...PVS, catalogName: "pvs" }), "release/26-7");
    assert.deepEqual(asked, []);
  });

  it("is development when no index sets one and the remote has it, else main", async () => {
    const docsRoot = vault();

    assert.equal(await repoBaseBranch({ docsRoot, repoCache: remoteWith(["development", "main"]).repoCache }, VAPI), "development");
    assert.equal(await repoBaseBranch({ docsRoot, repoCache: remoteWith(["main"]).repoCache }, VAPI), "main");
  });
});

describe("workBaseBranch", () => {
  it("takes the base the PBI says before the repo's", async () => {
    const { repoCache, asked } = remoteWith(["development"]);

    assert.equal(await workBaseBranch({ docsRoot: vault(), repoCache }, pbi("Production/7.267"), VAPI), "Production/7.267");
    assert.equal(await workBaseBranch({ docsRoot: vault(), repoCache }, pbi(null), VAPI), "development");
    assert.deepEqual(asked, ["VAPI development"]);
  });
});
