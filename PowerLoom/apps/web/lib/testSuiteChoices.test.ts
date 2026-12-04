import assert from "node:assert/strict";
import { it } from "node:test";
import type { RepoTestCaseFile } from "@/models/RepoTestCaseFile";
import { testSuiteChoicesOf } from "./testSuiteChoices";

const note = (repoName: string, feature: string): RepoTestCaseFile => ({ repoName, file: { path: `test-cases/x/${feature}.md`, repo: "x", feature, title: feature, featureNotes: [], cases: [] } });

it("lists every enabled repo with its features A to Z, and none for a repo without notes", () => {
  assert.deepEqual(testSuiteChoicesOf(["Api", "Web"], [note("Api", "login"), note("Api", "billing"), note("Gone", "x")]), [{ repo: "Api", features: ["billing", "login"] }, { repo: "Web", features: [] }]);
});
