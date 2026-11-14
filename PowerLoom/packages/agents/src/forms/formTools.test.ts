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

const FORM = { fields: [{ id: "decision", label: "Which way?", kind: "buttons", options: ["A", "B"] }, { id: "why", label: "Why", kind: "text" }] };
const BAD_FORM = { fields: [{ id: "x", label: "X", kind: "multiselect", options: ["only"] }] };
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

describe("the tools that create an item for a person take a form", () => {
  it("record_finding keeps the form on the finding, and stores it in the item's data", async () => {
    const findings: FindingDraft[] = [];
    const tool = createFindingTools({} as never, findings).find((entry) => entry.name === "record_finding")!;
    const input = z.object(tool.input).parse({ type: "question", project: "shop", title: "Archive after how long?", text: "The spec says soon.", impact: "The job has no cut-off.", suggested_action: "Pick a number of days.", evidence: ["PBI-1"], options: ["7 days", "30 days"], form: FORM });

    const noted = await tool.handler(input);
    const { db, rows } = recordingDb();

    await insertFindings(db, { id: "AT-1", pbiId: null, vault: "demo" } as never, 7, findings);

    assert.equal(noted.isError, undefined);
    assert.equal(findings[0].form?.fields[0].required, true);
    assert.deepEqual((rows[0].data as { form: unknown }).form, findings[0].form);
    assert.deepEqual(rows[0].data.options, ["7 days", "30 days"]);
  });

  it("record_finding without a form stores none, and a malformed one is refused", async () => {
    const findings: FindingDraft[] = [];
    const tool = createFindingTools({} as never, findings).find((entry) => entry.name === "record_finding")!;
    const plain = z.object(tool.input).parse({ type: "issue", project: "shop", title: "Defect", text: "It breaks.", impact: "Orders stay open.", suggested_action: "Fix the filter." });

    const noted = await tool.handler(plain);
    const refused = await tool.handler({ ...plain, form: BAD_FORM });
    const { db, rows } = recordingDb();

    await insertFindings(db, { id: "AT-1", pbiId: null, vault: "demo" } as never, 7, findings);

    assert.equal(noted.isError, undefined);
    assert.match(refused.text, /Not noted: Form field 1 is a multiselect: give 2 to 20 `options`/);
    assert.equal(refused.isError, true);
    assert.equal(findings.length, 1);
    assert.equal("form" in rows[0].data, false);
  });

  it("create_question keeps the form on the question draft and the commit stores it", async () => {
    const draft: RefinementDraft = { questions: [], researchTasks: [] } as unknown as RefinementDraft;
    const tool = createRefinementTools(draft, "pbi", [], noDuplicates).find((entry) => entry.name === "create_question")!;
    const input = z.object(tool.input).parse({ question: "Which way?", why: "It decides the design.", options: ["A", "B"], form: FORM });

    const noted = await tool.handler(input);
    const refused = await tool.handler({ ...input, question: "Another?", form: BAD_FORM });
    const { db, rows } = recordingDb();

    await insertQuestions(db, 7, 1, draft.questions);

    assert.equal(noted.isError, undefined);
    assert.equal(refused.isError, true);
    assert.equal(draft.questions.length, 1);
    assert.deepEqual((rows[0].data as { form: unknown }).form, draft.questions[0].form);
  });
});
