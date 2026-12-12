import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { mentionHrefs } from "./mentionHrefs";
import { taskHrefs } from "./taskHrefs";
import { agentUrl, managementHref } from "./webUrl";

const original = process.env.WEB_URL;

afterEach(() => {
  if (original === undefined) {
    delete process.env.WEB_URL;
  } else {
    process.env.WEB_URL = original;
  }
});

describe("Flow's links into Management", () => {
  it("open Management's pages while it is installed", () => {
    process.env.WEB_URL = "http://127.0.0.1:3100/";

    assert.equal(agentUrl("coder"), "http://127.0.0.1:3100/agents/coder");
    assert.equal(managementHref("/reviews/7"), "http://127.0.0.1:3100/reviews/7");
    assert.equal(taskHrefs.review(7, "c3"), "http://127.0.0.1:3100/reviews/7#c3");
    assert.equal(taskHrefs.pbiResult(42, "plan"), "http://127.0.0.1:3100/results/plan/PBI-42");
  });

  // The installer sets WEB_URL empty when Management isn't installed: the links would 404 in Flow.
  it("open Flow's not-installed page when WEB_URL is empty", () => {
    process.env.WEB_URL = "";

    assert.equal(agentUrl("coder"), "/not-installed/management");
    assert.equal(taskHrefs.review(7, "c3"), "/not-installed/management");
    assert.equal(taskHrefs.pbiResult(42, "plan"), "/not-installed/management");
    assert.equal(taskHrefs.guideDownload("T-1"), "/not-installed/management");
  });

  it("keep Flow's own pages relative", () => {
    process.env.WEB_URL = "";

    assert.equal(taskHrefs.pbi(42), "/pbis/42");
    assert.equal(taskHrefs.run(5), "/runs/5");
  });
});

describe("Mention links built from an address a server page read", () => {
  it("link a PBI to Flow's page and its result to the web app, like taskHrefs", () => {
    process.env.WEB_URL = "http://127.0.0.1:3100";

    const hrefs = mentionHrefs("http://127.0.0.1:3100");

    assert.equal(hrefs.pbi(42), taskHrefs.pbi(42));
    assert.equal(hrefs.pbiResult(42, "plan"), taskHrefs.pbiResult(42, "plan"));
    assert.equal(hrefs.pbiResult(42, "plan"), "http://127.0.0.1:3100/results/plan/PBI-42");
  });

  it("open Flow's not-installed page when the address is empty", () => {
    assert.equal(mentionHrefs("").pbiResult(42, "plan"), "/not-installed/management");
    assert.equal(mentionHrefs("").pbi(42), "/pbis/42");
  });
});
