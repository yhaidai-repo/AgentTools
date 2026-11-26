import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fakeDb } from "../devHubSources/fakeDb";
import type { AgentDeps } from "../models/AgentDeps";
import type { CatalogRepoRef } from "../repos/agentRepos";
import { heldCheckout, pinnedSourceOf } from "./pinnedSourceOf";

const SHA = "a".repeat(40);
const job = { taskId: "TT-1", agentId: "implementation", pbiId: 5 };
const repo: CatalogRepoRef = { name: "api", catalogName: "API", remoteUrl: "x", defaultBranch: "main" };

function depsWith(task: unknown[], note?: string, events: string[] = []): AgentDeps {
  const refs = { resolve: async () => ({ ref: "b", commit: SHA, ...(note ? { note } : {}) }) };
  const repoCache = {
    refs,
    remoteHasBranch: async () => false,
    acquire: async () => events.push("acquire"),
    release: () => events.push("release"),
    checkoutCommit: async () => events.push("checkout"),
    removeCheckout: async () => events.push("remove"),
  };

  return { db: fakeDb([task, []]), repoCache } as unknown as AgentDeps;
}

const findRepos = async () => [repo];

describe("pinnedSourceOf", () => {
  it("pins the commit of a task's branch that only the runner has", async () => {
    const deps = depsWith([{ vault: "docs", data: { branch: "powerloom/pbi-5", repo: "API" } }], "local, not pushed");

    const pinned = await pinnedSourceOf(deps, job, findRepos);

    assert.equal(pinned?.repo.name, "api");
    assert.equal(pinned?.commit, SHA);
  });

  it("pins nothing for a pushed branch, a task without a branch and a missing task", async () => {
    assert.equal(await pinnedSourceOf(depsWith([{ vault: "docs", data: { branch: "b", repo: "API" } }]), job, findRepos), undefined);
    assert.equal(await pinnedSourceOf(depsWith([{ vault: "docs", data: {} }], "local, not pushed"), job, findRepos), undefined);
    assert.equal(await pinnedSourceOf(depsWith([], "local, not pushed"), job, findRepos), undefined);
  });
});

describe("heldCheckout", () => {
  it("holds the repo from the checkout until the removal", async () => {
    const events: string[] = [];
    const { checkout } = heldCheckout(depsWith([], undefined, events).repoCache);

    await checkout.checkoutCommit(repo, SHA, "/p");
    await checkout.removeCheckout(repo, "/p");

    assert.deepEqual(events, ["acquire", "checkout", "remove", "release"]);
  });

  it("releases at once when the checkout fails, and not again on the removal that follows", async () => {
    const events: string[] = [];
    const cache = { ...depsWith([], undefined, events).repoCache, checkoutCommit: async () => { throw new Error("no commit"); } };
    const { checkout } = heldCheckout(cache as never);

    await assert.rejects(checkout.checkoutCommit(repo, SHA, "/p"), /no commit/);
    await checkout.removeCheckout(repo, "/p");

    assert.deepEqual(events, ["acquire", "release", "remove"]);
  });

  it("dispose removes a checkout nobody removed, releases its repo once, and can be called again", async () => {
    const events: string[] = [];
    const { checkout, dispose } = heldCheckout(depsWith([], undefined, events).repoCache);

    await checkout.checkoutCommit(repo, SHA, "/p");
    await dispose();
    await dispose();

    assert.deepEqual(events, ["acquire", "checkout", "remove", "release"]);
  });
});
