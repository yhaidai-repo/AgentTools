import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDeps } from "../models/AgentDeps";
import type { CatalogRepoRef } from "../repos/agentRepos";
import { fakeDb } from "./fakeDb";
import { unpushedAmong } from "./unpushedBranches";

const SHA = "a".repeat(40);
const context = { vault: "docs", agentId: "autotest", runId: 7, owner: "powerloom-run-7", taskId: "TT-1", pbiId: 1 };

function repo(name: string): CatalogRepoRef {
  return { name, catalogName: name.toUpperCase(), remoteUrl: `https://git/${name}`, defaultBranch: "main" };
}

function depsResolving(resolved: Record<string, { commit: string; note?: string } | Error>, builds: unknown[][] = [[]]): AgentDeps {
  const refs = {
    resolve: async (name: string) => {
      const answer = resolved[name];

      if (answer instanceof Error) {
        throw answer;
      }

      return { ref: "feature/x", ...answer };
    },
  };

  return { db: fakeDb(builds), repoCache: { refs, remoteHasBranch: async () => false } } as unknown as AgentDeps;
}

describe("unpushedAmong", () => {
  it("names the repos that have the branch only in the runner's clone, at the commit it is at, with the repo's default branch as base", async () => {
    const deps = depsResolving({ api: { commit: SHA, note: "local, not pushed" } });

    const found = await unpushedAmong(deps, context, [repo("api")], "feature/x");

    assert.deepEqual(found.map((entry) => [entry.repo.name, entry.branch, entry.sha, entry.base]), [["api", "feature/x", SHA, "main"]]);
  });

  it("takes the base the PBI's latest build was made from", async () => {
    const deps = depsResolving({ api: { commit: SHA, note: "local, not pushed" } }, [[{ build: { baseBranch: "release/2" } }]]);

    const [found] = await unpushedAmong(deps, context, [repo("api")], "feature/x");

    assert.equal(found.base, "release/2");
  });

  it("leaves out a pushed branch, a diverged one, an unreachable remote's and a repo that does not have it", async () => {
    const deps = depsResolving({
      pushed: { commit: SHA },
      diverged: { commit: SHA, note: "local, diverged from origin" },
      offline: { commit: SHA, note: "local, remote unreachable" },
      missing: new Error("couldn't find remote ref"),
    });

    const found = await unpushedAmong(deps, context, ["pushed", "diverged", "offline", "missing"].map(repo), "feature/x");

    assert.deepEqual(found, []);
  });
});
