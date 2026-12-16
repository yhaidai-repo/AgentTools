import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PageLinkBases } from "../models/PageLinkBases";
import { pageLinksBlock } from "./pageLinksBlock";
import { pageLinksOf } from "./pageLinksOf";
import { MAX_PAGE_LINKS, pageRefsOf } from "./pageRefsOf";

const BASES = { web: "http://127.0.0.1:3100/", flow: "http://127.0.0.1:3120" };

function linksOf(text: string, vault = "work", bases: PageLinkBases = BASES) {
  return pageLinksOf(pageRefsOf(text), () => vault, bases);
}

function urlsOf(text: string, vault = "work projects") {
  return linksOf(text, vault).map((link) => link.url);
}

describe("pageLinksOf", () => {
  it("links a review by its prId, also when its own url is empty", () => {
    const review = JSON.stringify({ prId: 4201, url: "", status: "open", tasks: [{ id: "RT-7", status: "done" }], runs: [{ id: 8870 }] });

    assert.deepEqual(urlsOf(review), [
      "http://127.0.0.1:3100/reviews/4201?vault=work%20projects",
      "http://127.0.0.1:3120/tasks/RT-7?vault=work%20projects",
    ]);
  });

  it("links a task to Flow and its run and PBI to Management", () => {
    const task = JSON.stringify({ taskId: "AT-12", runId: 8870, pbiId: 331, adoId: 332, executionId: "FX-3" });

    assert.deepEqual(urlsOf(task, "work"), [
      "http://127.0.0.1:3120/tasks/AT-12?vault=work",
      "http://127.0.0.1:3100/agents/runs/8870?vault=work",
      "http://127.0.0.1:3100/pbis/331?vault=work",
      "http://127.0.0.1:3100/pbis/332?vault=work",
      "http://127.0.0.1:3120/executions/FX-3?vault=work",
    ]);
  });

  it("finds RUN, FX and PBI ids written in a text that is not JSON", () => {
    const links = linksOf("RUN-8870 ended; FX-12 continues PBI-5. RUN-8870 again.");

    assert.deepEqual(links.map((link) => link.id), ["RUN-8870", "FX-12", "PBI-5"]);
    assert.equal(links[1]!.url, "http://127.0.0.1:3120/executions/FX-12?vault=work");
  });

  it("names each page once when the JSON and the text both carry it", () => {
    assert.equal(linksOf(JSON.stringify({ runId: 5, note: "see RUN-5" })).length, 1);
  });

  it("ignores ids that have no page and values of other keys", () => {
    const text = JSON.stringify({ id: "KI-053", other: "AT-9", prId: "abc", runId: -1, items: [{ id: "WWW-033" }] });

    assert.deepEqual(urlsOf(text), []);
  });

  it("leaves out the pages of an app that was not installed", () => {
    assert.deepEqual(linksOf(JSON.stringify({ taskId: "AT-1", runId: 2 }), "work", { web: "http://web", flow: "" }).map((link) => link.id), ["RUN-2"]);
  });

  it("stops at the cap", () => {
    const runs = Array.from({ length: 50 }, (_, index) => ({ runId: index + 1 }));

    assert.equal(linksOf(JSON.stringify(runs)).length, MAX_PAGE_LINKS);
  });

  it("answers nothing for a text without ids", () => {
    assert.deepEqual(linksOf("Nothing to see"), []);
  });

  it("names each page's own vault", () => {
    const links = pageLinksOf(pageRefsOf("RUN-1 and PBI-2"), (ref) => (ref.kind === "run" ? "alpha" : "beta"), BASES);

    assert.deepEqual(links.map((link) => link.url), ["http://127.0.0.1:3100/agents/runs/1?vault=alpha", "http://127.0.0.1:3100/pbis/2?vault=beta"]);
  });
});

describe("pageLinksBlock", () => {
  it("lists each page under a heading", () => {
    assert.equal(pageLinksBlock([{ id: "RUN-1", url: "http://x/1" }, { id: "PBI-2", url: "http://x/2" }]), "PowerLoom pages:\n- RUN-1: http://x/1\n- PBI-2: http://x/2");
  });
});
