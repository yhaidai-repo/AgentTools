import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pcCheckoutChoices } from "./pcCheckoutChoices";

const repos = [
  { kind: "local" as const, name: "repo-one", excluded: false },
  { kind: "ado" as const, name: "ado-repo", excluded: false },
  { kind: "local" as const, name: "repo-off", excluded: true },
  { kind: "local" as const, name: "repo-two", excluded: false },
];

describe("the PC checkouts PowerLoom knows", () => {
  it("are the enabled local repositories as folders of the repos folder", () => {
    assert.deepEqual(pcCheckoutChoices(repos, "D:/Projects"), [
      { name: "repo-one", path: "D:/Projects/repo-one" },
      { name: "repo-two", path: "D:/Projects/repo-two" },
    ]);
  });

  it("take the repos folder with or without a closing slash", () => {
    assert.equal(pcCheckoutChoices(repos, "D:\\Projects\\")[0].path, "D:\\Projects/repo-one");
    assert.equal(pcCheckoutChoices(repos, " D:/Projects/ ")[0].path, "D:/Projects/repo-one");
  });

  it("are none without a repos folder, so the form falls back to a typed path", () => {
    assert.deepEqual(pcCheckoutChoices(repos, undefined), []);
    assert.deepEqual(pcCheckoutChoices(repos, "  "), []);
  });

  it("are none for a vault with no local repository", () => {
    assert.deepEqual(pcCheckoutChoices([repos[1]], "D:/Projects"), []);
  });
});
