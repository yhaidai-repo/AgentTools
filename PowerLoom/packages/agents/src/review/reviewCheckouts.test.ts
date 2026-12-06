import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { checkoutPullRequest } from "./reviewCheckout";
import { clearReviewCheckouts } from "./reviewCheckouts";

async function cacheWithCheckouts(runIds: number[]): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "review-checkouts-"));

  for (const runId of runIds) {
    await mkdir(join(root, ".reviews", `run-${runId}`, "repo"), { recursive: true });
    await writeFile(join(root, ".reviews", `run-${runId}`, "repo", "file.txt"), "x");
  }

  return root;
}

describe("clearReviewCheckouts", () => {
  it("removes every run's checkout at a cold start", async (t) => {
    const root = await cacheWithCheckouts([7, 8]);
    t.after(() => rm(root, { recursive: true, force: true }));

    await clearReviewCheckouts(root);

    assert.deepEqual(await readdir(root), []);
  });

  it("keeps the checkouts of the runs in progress", async (t) => {
    const root = await cacheWithCheckouts([7, 8, 9]);
    t.after(() => rm(root, { recursive: true, force: true }));

    await clearReviewCheckouts(root, new Set([8]));

    assert.deepEqual(await readdir(join(root, ".reviews")), ["run-8"]);
  });

  it("does nothing without a checkouts folder", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "review-checkouts-"));
    t.after(() => rm(root, { recursive: true, force: true }));

    await clearReviewCheckouts(root, new Set([8]));
    await clearReviewCheckouts(root);

    assert.deepEqual(await readdir(root), []);
  });
});

describe("checkoutPullRequest", () => {
  const CHECKOUT = { path: "p", sourceCommit: "s", targetCommit: "t", mergeBase: "m" };
  const PR = { id: 9000004, origin: "runner", sourceRef: "refs/heads/feature/1-x", sourceCommit: "a".repeat(40), targetRef: "refs/heads/develop" };
  const REPO = { name: "Orders" } as never;

  function contextWith(calls: { name: string; args: unknown[] }[]): never {
    const repoCache = {
      checkoutPullRequest: async (...args: unknown[]) => { calls.push({ name: "checkoutPullRequest", args }); return CHECKOUT; },
      checkoutBranchHead: async (...args: unknown[]) => { calls.push({ name: "checkoutBranchHead", args }); return CHECKOUT; },
    };

    return { deps: { repoCache, repoCacheRoot: "root" } } as never;
  }

  it("checks a runner review out at the pinned commit, with the base fetched from origin", async () => {
    const calls: { name: string; args: unknown[] }[] = [];

    assert.equal(await checkoutPullRequest(contextWith(calls), 7, REPO, PR), CHECKOUT);
    assert.deepEqual(calls.map((call) => call.name), ["checkoutBranchHead"]);
    assert.deepEqual(calls[0].args[1], { sourceCommit: "a".repeat(40), base: "develop" });
    assert.equal(calls[0].args[2], join("root", ".reviews", "run-7", "Orders"));
  });

  it("reads a local-repo review of an Azure DevOps repo from its checkout in the repos folder, not from origin", async () => {
    const calls: { name: string; args: unknown[] }[] = [];
    const adoRepo = { name: "PVS", catalogName: "PVS", remoteUrl: "https://dev.azure.com/org/proj/_git/PVS" } as never;

    await checkoutPullRequest(contextWith(calls), 7, adoRepo, { ...PR, origin: "local-repo" });

    assert.equal(calls[0].args[3], "/repos/PVS");
  });

  it("uses the catalogue name and the configured mount for that folder", async () => {
    const calls: { name: string; args: unknown[] }[] = [];
    const adoRepo = { name: "My-Repo", catalogName: "My Repo", remoteUrl: "https://dev.azure.com/org/proj/_git/My%20Repo" } as never;
    const context = { deps: { ...(contextWith(calls) as { deps: object }).deps, pcCheckouts: { folder: { hostRoot: "D:/Projects", mount: "/work/repos" } } } } as never;

    await checkoutPullRequest(context, 7, adoRepo, { ...PR, origin: "local-repo" });

    assert.equal(calls[0].args[3], "/work/repos/My Repo");
  });

  it("fetches a local repo's local-repo review from its origin, which is that folder", async () => {
    const calls: { name: string; args: unknown[] }[] = [];
    const localRepo = { name: "Orders", catalogName: "Orders", remoteUrl: "/repos/Orders" } as never;

    await checkoutPullRequest(contextWith(calls), 7, localRepo, { ...PR, origin: "local-repo" });

    assert.equal(calls[0].args[3], undefined);
  });

  it("leaves a pull request review's branches to origin", async () => {
    const calls: { name: string; args: unknown[] }[] = [];
    const adoRepo = { name: "PVS", catalogName: "PVS", remoteUrl: "https://dev.azure.com/org/proj/_git/PVS" } as never;

    await checkoutPullRequest(contextWith(calls), 7, adoRepo, { ...PR, origin: "sync" });

    assert.equal(calls[0].args[3], undefined);
  });

  for (const origin of ["sync", "user", "local", "local-repo", "github"]) {
    it(`keeps the existing checkout of a ${origin} review`, async () => {
      const calls: { name: string; args: unknown[] }[] = [];

      await checkoutPullRequest(contextWith(calls), 7, REPO, { ...PR, origin });

      assert.deepEqual(calls.map((call) => call.name), ["checkoutPullRequest"]);
      assert.deepEqual(calls[0].args[1], { id: PR.id, sourceRef: PR.sourceRef, targetRef: PR.targetRef });
    });
  }
});
