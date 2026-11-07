import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { repoCatalogNames, toRepoRef } from "./agentRepos";

describe("repoCatalogNames", () => {
  it("names a repo by its catalogue name, not by the folder name that replaced its spaces", () => {
    const ref = toRepoRef({ id: "r1", name: "Sample Repo", remoteUrl: "https://example.com/sample.git", defaultBranch: "main" } as Parameters<typeof toRepoRef>[0]);

    assert.equal(ref.name, "Sample-Repo");
    assert.deepEqual(repoCatalogNames([ref]), ["Sample Repo"]);
  });

  it("falls back to the folder name for a repo the catalogue didn't give", () => {
    assert.deepEqual(repoCatalogNames([{ name: "scratch", remoteUrl: "x", defaultBranch: "main" }]), ["scratch"]);
  });
});
