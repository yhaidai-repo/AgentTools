import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adoThreadUrl } from "./threadLink";

describe("a reviewer's thread in Azure DevOps", () => {
  it("opens on the PR's page with the thread's discussion", () => {
    assert.equal(adoThreadUrl("https://dev.azure.com/org/proj/_git/repo/pullrequest/512", 4412), "https://dev.azure.com/org/proj/_git/repo/pullrequest/512?discussionId=4412");
    assert.equal(adoThreadUrl("https://dev.azure.com/org/proj/_git/repo/pullrequest/512?_a=files", 7), "https://dev.azure.com/org/proj/_git/repo/pullrequest/512?_a=files&discussionId=7");
  });

  it("has no link without an Azure DevOps pull request url", () => {
    assert.equal(adoThreadUrl(null, 1), null);
    assert.equal(adoThreadUrl("", 1), null);
    assert.equal(adoThreadUrl("https://github.com/org/repo/pull/42", 1), null);
  });
});
