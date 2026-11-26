import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { contentHash } from "@powerloom/core";
import type { localItem, workItem } from "@powerloom/db";
import type { CatalogRepoRef } from "../repos/agentRepos";
import type { PullRequestSource } from "./models/PullRequestSource";
import type { WorkTarget } from "./models/WorkTarget";
import { firstNamed, repoNamesOf, taskRepoSource } from "./workRepo";
import { workHold, workBranch, workContentHash, workOwner, workSubject, workVault } from "./workTarget";

type ItemRow = typeof localItem.$inferSelect;

const pbiTarget = (overrides: Record<string, unknown> = {}, branch = "powerloom/pbi-41", base: string | null = null, baseQuestion: string | null = null, pullRequests: PullRequestSource[] = []): WorkTarget => ({ kind: "pbi", pbi: { adoId: 41, parentId: null, vault: "work", contentHash: "pbi-hash", ...overrides } as unknown as typeof workItem.$inferSelect, branch, base, baseQuestion, pullRequests });
const taskOf = (overrides: Record<string, unknown> = {}) => ({ id: "TT-001", vault: "personal", title: "Export orders", body: "As CSV", data: { doneWhen: "One row per order" }, ...overrides }) as unknown as ItemRow;
const taskTarget = (overrides: Record<string, unknown> = {}): WorkTarget => ({ kind: "task", root: taskOf(overrides) });
const repo = (catalogName: string): CatalogRepoRef => ({ catalogName, name: catalogName.replaceAll(" ", "-"), remoteUrl: `https://example.invalid/${catalogName}`, defaultBranch: "main" });

describe("the branch of the work", () => {
  it("is the PBI's stored branch, a child item's being the one of the top of its parents", () => {
    assert.equal(workBranch(pbiTarget()), "powerloom/pbi-41");
    assert.equal(workBranch(pbiTarget({ adoId: 44, parentId: 43 }, "feature/41-export-orders")), "feature/41-export-orders");
  });

  it("is the root task's for a task, so planning and implementation share it", () => {
    assert.equal(workBranch(taskTarget()), "powerloom/task-TT-001");
  });
});

describe("what holds the work branch", () => {
  it("is nothing for a normal PBI and for a task", () => {
    assert.equal(workHold(pbiTarget(), "PVS"), null);
    assert.equal(workHold(taskTarget(), "PVS"), null);
  });

  it("is a question for a person when nobody said a hot-fix's base", () => {
    assert.deepEqual(workHold(pbiTarget({}, "bugfix/41-fix", null, "Ask which release."), "PVS"), { kind: "base-question", reason: "Ask which release." });
  });

  it("waits for the pull request's branch before anything else when the PBI's pull request in the repo comes from another branch", () => {
    const target = pbiTarget({}, "feature/41-fix", null, "Ask which release.", [{ id: 6491, repoName: "PVS", branch: "feature/41-Fix" }]);

    assert.equal(workHold(target, "pvs")?.kind, "pull-request");
    assert.match(workHold(target, "pvs")!.reason, /PR 6491 from feature\/41-Fix/);
  });

  it("goes on when the work branch is the pull request's, or the pull request is in another repo", () => {
    const pullRequests = [{ id: 6491, repoName: "PVS", branch: "feature/41-Fix" }];

    assert.equal(workHold(pbiTarget({}, "feature/41-Fix", null, null, pullRequests), "PVS"), null);
    assert.equal(workHold(pbiTarget({}, "feature/41-fix", null, null, pullRequests), "VAPI"), null);
  });
});

describe("the owner of the work's plan and build versions", () => {
  it("is the PBI, or the root task for a task, never both", () => {
    assert.deepEqual(workOwner(pbiTarget()), { pbiId: 41, taskId: null });
    assert.deepEqual(workOwner(taskTarget()), { pbiId: null, taskId: "TT-001" });
  });
});

describe("the work's subject and vault", () => {
  it("name the PBI or the task the messages talk about, and where it lives", () => {
    assert.deepEqual([workSubject(pbiTarget()), workVault(pbiTarget())], ["PBI", "work"]);
    assert.deepEqual([workSubject(taskTarget()), workVault(taskTarget())], ["task", "personal"]);
  });
});

describe("workContentHash", () => {
  it("is the PBI's own hash", () => {
    assert.equal(workContentHash(pbiTarget()), "pbi-hash");
  });

  it("changes with the task's title or body and with nothing else, a stored doneWhen included", () => {
    const planned = workContentHash(taskTarget());

    assert.equal(workContentHash(taskTarget({ data: { doneWhen: "One row per order", flowNodeId: "plan" } })), planned);
    assert.equal(workContentHash(taskTarget({ data: { doneWhen: "A header too" } })), planned);
    assert.notEqual(workContentHash(taskTarget({ title: "Export invoices" })), planned);
    assert.notEqual(workContentHash(taskTarget({ body: "As JSON" })), planned);
  });

  it("keeps the fields apart, so moving text from one to the next is a change", () => {
    assert.notEqual(workContentHash(taskTarget({ title: "AB", body: "C" })), workContentHash(taskTarget({ title: "A", body: "BC" })));
    assert.equal(workContentHash(taskTarget({ body: null, data: null })), contentHash(JSON.stringify(["Export orders", ""])));
  });
});

describe("the repo of a task", () => {
  it("is the first of its repos the catalogue has, in the order the task names them", () => {
    const named = taskOf({ data: { repos: ["Web", "api"] } });
    const source = taskRepoSource(named, named);

    assert.deepEqual(source, { vault: "personal", names: ["Web", "api"] });
    assert.equal(firstNamed([repo("api"), repo("Web")], source.names)?.catalogName, "Web");
  });

  it("is none when the catalogue has none of them, which blocks the run", () => {
    assert.equal(firstNamed([repo("api")], ["Web"]), null);
    assert.equal(firstNamed([], []), null);
  });

  it("is the root's when the task names none of its own (an implementation task a flow made)", () => {
    const root = taskOf({ data: { repos: ["Web"] } });
    const own = taskOf({ id: "XT-004", vault: "personal", data: {} });

    assert.deepEqual(taskRepoSource(root, own), { vault: "personal", names: ["Web"] });
  });

  it("reads only text names", () => {
    assert.deepEqual(repoNamesOf(taskOf({ data: { repos: ["Web", 3, null] } })), ["Web"]);
    assert.deepEqual(repoNamesOf(taskOf({ data: { repos: "Web" } })), []);
    assert.deepEqual(repoNamesOf(taskOf({ data: null })), []);
  });
});
