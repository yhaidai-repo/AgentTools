import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildResource, isBuildApproved } from "./buildApproval";
import { fakeDb } from "./fakeDb";

const SHA = "a".repeat(40);

describe("buildResource", () => {
  it("names the repo and the commit, and keeps the full commit as the target the approval is bound to", () => {
    assert.deepEqual(buildResource("api", SHA), { kind: "localStack", resource: `build of unpushed api@${"a".repeat(12)}`, target: SHA });
  });
});

describe("isBuildApproved", () => {
  it("is true when a closed approval task was answered Approve", async () => {
    assert.equal(await isBuildApproved(fakeDb([[{ status: "done", resolution: "### 1. Approval\n\nApprove\n" }]]), "docs", "api", SHA), true);
  });

  it("is false for Don't build, for an empty answer and for no closed task", async () => {
    assert.equal(await isBuildApproved(fakeDb([[{ status: "done", resolution: "### 1. Approval\n\nDon't build\n" }]]), "docs", "api", SHA), false);
    assert.equal(await isBuildApproved(fakeDb([[{ status: "done", resolution: null }]]), "docs", "api", SHA), false);
    assert.equal(await isBuildApproved(fakeDb([[]]), "docs", "api", SHA), false);
  });
});
