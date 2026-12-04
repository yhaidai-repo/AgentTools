import assert from "node:assert/strict";
import { it } from "node:test";
import { testCasesUrl } from "./testCasesUrl";

it("names the tab and leaves out all, the first page and an empty search", () => {
  assert.equal(testCasesUrl({ repo: "all", feature: "all", result: "all", search: "" }), "/reviews?tab=cases");
  assert.equal(testCasesUrl({ repo: "PowerLoom", feature: "login", result: "fail", search: "sign in", page: 1, size: 50 }), "/reviews?tab=cases&repo=PowerLoom&feature=login&result=fail&q=sign+in&size=50");
  assert.equal(testCasesUrl({ page: 3 }), "/reviews?tab=cases&page=3");
});
