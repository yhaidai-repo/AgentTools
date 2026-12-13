import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { repo as dbRepo, workItem } from "@powerloom/db";
import { branchReviewPlaceOf, NO_WORK_BRANCH } from "./branchReviewPlace";

const REPO_ROW = { id: "r1", name: "Orders", remoteUrl: "https://example.com/orders.git", defaultBranch: "develop" };

type WorkRow = { workBranch: string | null; workBaseBranch: string | null };

// A database whose every query chain answers the rows of the table it reads, whatever the conditions.
function chain(rows: unknown[]): unknown {
  return new Proxy({}, { get: (_, key) => (key === "then" ? (resolve: (rows: unknown[]) => void, reject: (error: unknown) => void) => Promise.resolve(rows).then(resolve, reject) : () => chain(rows)) });
}

function depsOf(work: WorkRow, repos: unknown[] = [REPO_ROW], remoteBranches: string[] = []) {
  const rowsOf = (table: unknown): unknown[] => (table === workItem ? [work] : table === dbRepo ? repos : []);

  return {
    db: { select: () => ({ from: (table: unknown) => chain(rowsOf(table)) }) },
    docsRoot: "no-such-vault-folder",
    repoCache: { remoteHasBranch: async (_repo: unknown, branch: string) => remoteBranches.includes(branch) },
  } as never;
}

const task = (overrides: object = {}) => ({ id: "XT-011", vault: "work", pbiId: 7, data: { repos: ["Orders"] }, ...overrides }) as never;

const NO_BRANCH: WorkRow = { workBranch: null, workBaseBranch: null };

describe("branchReviewPlaceOf", () => {
  it("reviews the branch of the PC checkout of a task with no PBI against the repo's base, in the repo the task names", async () => {
    const found = await branchReviewPlaceOf(depsOf(NO_BRANCH, [REPO_ROW], ["development"]), task({ pbiId: null }), "feature/checkout");

    assert.equal(found.problem, null);
    assert.deepEqual([found.place?.pbiId, found.place?.repo.catalogName, found.place?.branch, found.place?.base], [null, "Orders", "feature/checkout", "development"]);
  });

  it("falls back on main as the base of a task with no PBI when the remote has no development branch", async () => {
    const found = await branchReviewPlaceOf(depsOf(NO_BRANCH), task({ pbiId: null }), "feature/checkout");

    assert.equal(found.place?.base, "main");
  });

  it("reviews the PC checkout's branch of a PBI that has no work branch yet, against the PBI's base", async () => {
    const found = await branchReviewPlaceOf(depsOf({ workBranch: null, workBaseBranch: "release/9" }), task(), "feature/checkout");

    assert.deepEqual([found.place?.pbiId, found.place?.branch, found.place?.base], [7, "feature/checkout", "release/9"]);
  });

  it("prefers the PBI's stored work branch to the PC checkout's", async () => {
    const found = await branchReviewPlaceOf(depsOf({ workBranch: "feature/7-orders", workBaseBranch: null }), task(), "feature/checkout");

    assert.equal(found.place?.branch, "feature/7-orders");
  });

  it("refuses with the reason when there is no branch, no repo, or no PBI to name the repo", async () => {
    const withoutBranch = await branchReviewPlaceOf(depsOf(NO_BRANCH), task({ pbiId: null }));
    const withoutPbiBranch = await branchReviewPlaceOf(depsOf(NO_BRANCH), task());
    const unknownRepo = await branchReviewPlaceOf(depsOf(NO_BRANCH, []), task({ pbiId: null }), "feature/checkout");
    const unnamedRepo = await branchReviewPlaceOf(depsOf(NO_BRANCH), task({ pbiId: null, data: {} }), "feature/checkout");

    for (const found of [withoutBranch, withoutPbiBranch, unknownRepo, unnamedRepo]) {
      assert.deepEqual([found.place, found.problem], [null, NO_WORK_BRANCH]);
    }
  });
});
