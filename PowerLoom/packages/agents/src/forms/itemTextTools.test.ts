import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { z } from "zod";
import type { DuplicateGuard } from "../DuplicateGuard";
import { createFindingTools } from "../findingTools";
import { insertFindings } from "../findings";
import { insertQuestions } from "../refinement/insertQuestions";
import type { RefinementDraft } from "../refinement/models/RefinementDraft";
import { createRefinementTools } from "../refinement/refinementTools";
import type { FindingDraft } from "../techWriter/models/FindingDraft";

const noDuplicates = { check: () => null, remember: () => undefined } as unknown as DuplicateGuard;

function recordingDb() {
  const rows: Record<string, any>[] = [];
  let sequence = 0;
  const db = {
    execute: async () => ({ rows: [{ id: `ID-${++sequence}` }] }),
    insert: (table: unknown) => ({ values: async (value: Record<string, any>) => { if (table === localItem) rows.push(value); } }),
  } as unknown as PowerLoomDb;

  return { db, rows };
}

function questionTool(draft: RefinementDraft) {
  return createRefinementTools(draft, "pbi", [], noDuplicates).find((entry) => entry.name === "create_question")!;
}

function findingTool(findings: FindingDraft[]) {
  return createFindingTools({} as never, findings).find((entry) => entry.name === "record_finding")!;
}

const SHORT_QUESTION = { question: "Archive after 7 or 30 days?", why: "The job needs a cut-off.", options: ["7 days", "30 days"], recommended: "30 days" };
const SHORT_FINDING = { type: "issue", project: "shop", title: "Archiver skips orders", text: "OrderArchiver skips orders without an expiry.", impact: "Those orders stay open.", suggested_action: "Archive them after 30 days.", evidence: ["RUN-812", "shop/orders/expiry.md"] };

describe("create_question", () => {
  it("notes a short question with its recommended option and stores it in the item's data", async () => {
    const draft = { questions: [] } as unknown as RefinementDraft;
    const tool = questionTool(draft);
    const { db, rows } = recordingDb();

    const noted = await tool.handler(z.object(tool.input).parse(SHORT_QUESTION));
    await insertQuestions(db, 7, 1, draft.questions);

    assert.equal(noted.isError, undefined);
    assert.equal(rows[0].body, "Archive after 7 or 30 days?");
    assert.equal(rows[0].data.recommended, "30 days");
  });

  it("refuses a question, a why and an option over the limits, naming each field and its limit", async () => {
    const draft = { questions: [] } as unknown as RefinementDraft;
    const tool = questionTool(draft);

    const refused = await tool.handler(z.object(tool.input).parse({ question: "q".repeat(450), why: "w".repeat(310), options: ["fine", "o".repeat(101)], recommended: null }));

    assert.equal(refused.isError, true);
    assert.match(refused.text, /^Not noted, shorten and call create_question again:/);
    assert.match(refused.text, /question is 450 characters; it may be at most 300/);
    assert.match(refused.text, /why is 310 characters; it may be at most 300/);
    assert.match(refused.text, /option 2 is 101 characters; it may be at most 100/);
    assert.equal(draft.questions.length, 0);
  });

  it("refuses a recommended option that is not among the options", async () => {
    const draft = { questions: [] } as unknown as RefinementDraft;
    const tool = questionTool(draft);

    const refused = await tool.handler(z.object(tool.input).parse({ ...SHORT_QUESTION, recommended: "60 days" }));

    assert.match(refused.text, /recommended "60 days" is not one of the options/);
    assert.equal(draft.questions.length, 0);
  });

  it("tells the agent the limits in the tool's description", () => {
    const tool = questionTool({ questions: [] } as unknown as RefinementDraft);

    assert.match(tool.description, /at most 300 characters/);
    assert.match(tool.description, /at most 100 characters each/);
  });
});

describe("record_finding", () => {
  it("notes a short finding and stores what was found, impact, action and evidence apart in the item's data", async () => {
    const findings: FindingDraft[] = [];
    const tool = findingTool(findings);
    const { db, rows } = recordingDb();

    const noted = await tool.handler(z.object(tool.input).parse(SHORT_FINDING));
    await insertFindings(db, { id: "AT-1", pbiId: null, vault: "demo" } as never, 7, findings);

    assert.equal(noted.isError, undefined);
    assert.equal(rows[0].body, "OrderArchiver skips orders without an expiry.");
    assert.equal(rows[0].data.impact, "Those orders stay open.");
    assert.equal(rows[0].data.action, "Archive them after 30 days.");
    assert.deepEqual(rows[0].data.evidence, ["RUN-812", "shop/orders/expiry.md"]);
  });

  it("requires the impact and the suggested action", () => {
    const tool = findingTool([]);
    const { impact: _impact, suggested_action: _action, ...withoutThem } = SHORT_FINDING;

    assert.equal(z.object(tool.input).safeParse(withoutThem).success, false);
  });

  it("refuses text, impact, action and an evidence entry over the limits, naming each field and its limit", async () => {
    const findings: FindingDraft[] = [];
    const tool = findingTool(findings);

    const refused = await tool.handler(z.object(tool.input).parse({ ...SHORT_FINDING, text: "t".repeat(500), impact: "i".repeat(301), suggested_action: "a".repeat(900), evidence: ["ok", "e".repeat(250)] }));

    assert.equal(refused.isError, true);
    assert.match(refused.text, /^Not noted, shorten and call record_finding again:/);
    assert.match(refused.text, /text \(what was found\) is 500 characters; it may be at most 300/);
    assert.match(refused.text, /impact is 301 characters; it may be at most 300/);
    assert.match(refused.text, /suggested_action is 900 characters; it may be at most 300/);
    assert.match(refused.text, /evidence 2 is 250 characters; it may be at most 200/);
    assert.equal(findings.length, 0);
  });

  it("takes a call from before the impact and the suggested action again when a run resumes, without failing the replay", async () => {
    const findings: FindingDraft[] = [];
    const tool = findingTool(findings);
    const oldCall = { type: "issue", project: "shop", title: "Defect", text: "It breaks." };

    const replayed = await tool.handler(oldCall as never);

    assert.equal(replayed.isError, undefined, replayed.text);
    assert.deepEqual([findings[0].impact, findings[0].action, findings[0].evidence], ["", "", []]);
  });

  it("tells the agent the limits in the tool's description", () => {
    const tool = findingTool([]);

    assert.match(tool.description, /at most 300 characters/);
  });
});
