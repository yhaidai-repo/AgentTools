import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defineTool } from "@agenttools/runtime";
import { z } from "zod";
import { ReadLog } from "../evidence/ReadLog";
import { recordReads } from "../evidence/recordReads";
import type { PbiDocument } from "./models/PbiDocument";
import { unnamedProblem, unreadDocuments } from "./unreadDocuments";

const PAGE_URL = "https://x.atlassian.net/wiki/spaces/S/pages/55/Signals-Generation";

// PBI 30669: the spec as text, the Figma chart as an image, and a Confluence page that is no upload.
const SPEC: PbiDocument = { ref: "ATT-291", label: "ATT-291 (spec.md)", hasText: true, url: null, title: null };
const CHART: PbiDocument = { ref: "ATT-113", label: "ATT-113 (chart.png)", hasText: false, url: null, title: null };
const PAGE: PbiDocument = { ref: PAGE_URL, label: `Signals Architecture - Signals Generation (${PAGE_URL})`, hasText: true, url: PAGE_URL, title: "Signals Architecture - Signals Generation" };
const DOCUMENTS = [SPEC, CHART, PAGE];

function logWith(...reads: { tool: string; input: object }[]): ReadLog {
  const log = new ReadLog("PBI 30669");

  reads.forEach((read) => log.add("text", read));

  return log;
}

describe("the documents of a PBI a run did not read", () => {
  it("are every document when nothing was opened", () => {
    assert.deepEqual(unreadDocuments(DOCUMENTS, new ReadLog("first message")), DOCUMENTS);
  });

  it("are the chart and the page after a read of the spec only", () => {
    const log = logWith({ tool: "read_attachment", input: { id: "ATT-291", offset: 0 } });

    assert.deepEqual(unreadDocuments(DOCUMENTS, log), [CHART, PAGE]);
  });

  it("count a read through ref_read, any letter case, and a page read by its link", () => {
    const log = logWith({ tool: "ref_read", input: { ref: "att-113" } }, { tool: "read_confluence_page", input: { url: ` ${PAGE_URL} ` } });

    assert.deepEqual(unreadDocuments(DOCUMENTS, log), [SPEC]);
  });

  it("count a stored Confluence page opened by its link", () => {
    const stored = { ...PAGE, ref: "ATT-40", label: "ATT-40 (page.html)" };

    assert.deepEqual(unreadDocuments([stored], logWith({ tool: "read_confluence_page", input: { url: PAGE_URL } })), []);
  });

  it("don't count another tool's input that happens to name one", () => {
    const log = logWith({ tool: "search_docs", input: { id: "ATT-291", ref: "ATT-113", url: PAGE_URL } });

    assert.deepEqual(unreadDocuments(DOCUMENTS, log), DOCUMENTS);
  });

  it("count a read restored from an earlier run of the conversation", async () => {
    const log = new ReadLog("PBI 30669");
    const [tool] = recordReads([defineTool({ name: "read_attachment", annotations: { readOnly: true }, description: "reads", input: { id: z.string() }, handler: async () => ({ text: "" }) })], log);

    tool.restore!({ id: "ATT-291" }, "the spec\n\n[source S4]");

    assert.deepEqual(unreadDocuments(DOCUMENTS, log), [CHART, PAGE]);
  });
});

describe("the unread documents a text names", () => {
  const unread = [CHART, PAGE];

  it("are no problem once each is named by its ref, its title or its link", () => {
    assert.equal(unnamedProblem(unread, "ATT-113 (image, not read) and the page Signals Architecture - Signals Generation."), null);
    assert.equal(unnamedProblem(unread, `ATT-113 not read: an image. ${PAGE_URL} not read: no access.`), null);
    assert.equal(unnamedProblem(unread, "signals architecture - signals generation not read; att-113 not read"), null);
  });

  it("are no problem when nothing is unread", () => {
    assert.equal(unnamedProblem([], "Read the PBI."), null);
  });

  it("are listed, each with how to read it or that it has none, when the text names neither", () => {
    const problem = unnamedProblem(unread, "Read the PBI and the Confluence draft.")!;

    assert.match(problem, /^The PBI's documents below were neither read in this run nor named as not read\./);
    assert.match(problem, /- ATT-113 \(chart\.png\): it has no text: name it/);
    assert.match(problem, /- Signals Architecture - Signals Generation \(https:\/\/x\.atlassian\.net.*\): read it with read_confluence_page/);
    assert.match(unnamedProblem([SPEC], "x")!, /- ATT-291 \(spec\.md\): read it with read_attachment$/);
  });

  it("lists only the document still unnamed", () => {
    const problem = unnamedProblem(unread, "ATT-113 not read: an image.")!;

    assert.doesNotMatch(problem, /ATT-113/);
    assert.match(problem, /Signals Architecture/);
  });

  it("does not take ATT-1130 or ATT-11 for ATT-113", () => {
    assert.match(unnamedProblem([CHART], "ATT-1130 not read, ATT-11 not read")!, /ATT-113/);
  });
});
