import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { refinement } from "@powerloom/db";
import { ReadLog } from "../evidence/ReadLog";
import { loadPrompt } from "../prompts";
import { refinementBlock } from "../research/researchMessage";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { withTaskIds } from "./commitBetterRefinement";
import type { BetterRefinementDraft } from "./models/BetterRefinementDraft";
import { createRefinementTool } from "./refinementTool";

type Input = Parameters<ReturnType<typeof createRefinementTool>["handler"]>[0];

const PBI = [{ source: "S0", ref: "PBI-36756 description", note: "the vendor shows as SexOffendersSearchProvider" }];

function emptyDraft(): BetterRefinementDraft {
  return { refinement: null, captures: [], pages: [] };
}

function input(overrides: Record<string, unknown> = {}): Input {
  return {
    summary: "The billable features report shows a raw provider key instead of the vendor name.",
    scope_in: ["Sex Offender sheet vendor column"],
    scope_out: ["Other sheets"],
    ac_gaps: [],
    sources: [{ what: "PBI description and notes", evidence: PBI }],
    repos: [{ name: "POS", reason: "the report SP lives there", evidence: PBI }, { name: "VAPI v2", reason: "provider keys come from it", evidence: [] }],
    affected_areas: [{ area: "Billable Features report", change: "vendor column", evidence: PBI }],
    test_data: { applicable: true, given: [], missing: ["A tenant with SO transactions before June 2026, on QA2"], reason: "the symptom shows only in old data" },
    dependencies: [],
    blockers: [{ what: "Is the null provider id real on QA2?", resolved_by: "new:1", evidence: PBI }],
    assumptions: [],
    relevant_docs: [],
    skills: [],
    relevant_pages: [],
    status: "complete",
    next_reason: "The premise must be checked before a fix is planned.",
    ...overrides,
  } as Input;
}

const userTask = { assignee: "user", kind: "task" } as CreatedTask;

describe("write_refinement (Better Refinement)", () => {
  it("saves the readable columns and the details, marking unverified repos and listing blockers as dependencies", async () => {
    const draft = emptyDraft();
    const tool = createRefinementTool(draft, new ReadLog("PBI-36756"), [], [userTask]);

    const result = await tool.handler(input());

    assert.equal(result.text, "Refinement saved (complete).");
    assert.deepEqual(draft.refinement?.repos.map((repo) => repo.reason), ["the report SP lives there (code: PBI-36756 description)", "provider keys come from it (unverified)"]);
    assert.deepEqual(draft.refinement?.dependencies, ["Blocker: Is the null provider id real on QA2? (resolved by new:1)"]);
    assert.equal(draft.refinement?.details.testData.missing.length, 1);
  });

  it("leaves the estimate to record_estimate", () => {
    const tool = createRefinementTool(emptyDraft(), new ReadLog("PBI-36756"), [], [userTask]);

    assert.equal("estimate" in tool.input, false);
    assert.match(tool.description, /record_estimate: the run isn't complete without it/);
  });

  it("refuses a user-visible gap without a question only the user answers, and keeps a technical one as a note", async () => {
    const draft = emptyDraft();
    const gap = { gap: "Which limit shows for several facilities?", suggestion: "Show the largest", user_visible: true, question: "new:1" };
    const unasked = createRefinementTool(draft, new ReadLog("PBI-36756"), [], [userTask]);

    const withoutQuestion = await unasked.handler(input({ ac_gaps: [{ ...gap, question: null }] }));
    const unmarkedQuestion = await unasked.handler(input({ ac_gaps: [gap] }));
    const asked = await createRefinementTool(draft, new ReadLog("PBI-36756"), [], [{ ...userTask, userDecides: true }])
      .handler(input({ ac_gaps: [gap, { gap: "No index is named", suggestion: "Name it", user_visible: false, question: null }] }));

    assert.match(withoutQuestion.text, /changes what a user sees: ask it first/);
    assert.match(unmarkedQuestion.text, /changes what a user sees: ask it first/);
    assert.equal(asked.isError, undefined);
    assert.deepEqual(withTaskIds(draft.refinement!, ["Q-36756-001"]).acGaps.map((row) => row.suggestion), ["Show the largest (asked in Q-36756-001)", "Name it"]);
  });

  it("refuses a blocker whose task wasn't created and evidence the run never read", async () => {
    const draft = emptyDraft();
    const tool = createRefinementTool(draft, new ReadLog("PBI-36756"), [], []);
    const invented = [{ area: "Report SP", change: "join", evidence: [{ source: "S9", ref: "POS/Database/report.sql", note: "assumed" }] }];

    const result = await tool.handler(input({ affected_areas: invented }));

    assert.equal(result.isError, true);
    assert.match(result.text, /cites S9, which this run never read/);
    assert.match(result.text, /resolved by "new:1", which is neither an item id nor a task you created/);
    assert.equal(draft.refinement, null);
  });
});

describe("withTaskIds", () => {
  it("gives blockers the ids their tasks got at the commit", async () => {
    const draft = emptyDraft();

    await createRefinementTool(draft, new ReadLog("PBI-36756"), [], [userTask]).handler(input());

    const resolved = withTaskIds(draft.refinement!, ["HT-36756-004"]);

    assert.equal(resolved.details.blockers[0].resolvedBy, "HT-36756-004");
    assert.deepEqual(resolved.dependencies, ["Blocker: Is the null provider id real on QA2? (resolved by HT-36756-004)"]);
  });
});

describe("refinementBlock", () => {
  it("adds Better Refinement's details for research and design", async () => {
    const draft = emptyDraft();

    await createRefinementTool(draft, new ReadLog("PBI-36756"), [], [userTask]).handler(input());

    const row = { ...draft.refinement!, version: 3, docsRead: [], details: draft.refinement!.details } as unknown as typeof refinement.$inferSelect;
    const block = refinementBlock(row);

    assert.match(block, /Affected areas:\n- Billable Features report: vendor column/);
    assert.match(block, /Test data:\n- missing: A tenant with SO transactions before June 2026, on QA2/);
    assert.match(block, /Blockers:\n- Is the null provider id real on QA2\? \(resolved by new:1\)/);
  });
});

describe("better-refinement prompt", () => {
  it("starts with the shared framework and records both versions", async () => {
    const prompt = await loadPrompt("better-refinement", { team: "Catalog" });

    assert.equal(prompt.version, "v16+framework.v18");
    assert.match(prompt.text, /^## How you work/);
    assert.match(prompt.text, /You are Better Refinement for one PBI or one task of the Catalog team/);
  });

  it("asks every acceptance-criteria gap a user would see as a question only the user answers", async () => {
    const prompt = await loadPrompt("better-refinement", { team: "Catalog" });

    assert.match(prompt.text, /Which acceptance-criteria gaps change what a user sees: ask each one \("User-visible choices"\), also when it blocks nothing else/);
    assert.match(prompt.text, /## User-visible choices/);
    assert.match(prompt.text, /texts, labels, numbers and limits, which screens or rows\s+show, validation messages/);
    assert.match(prompt.text, /`user_decides: true`,\s+`blocking: true`, short options and `recommended`/);
    assert.match(prompt.text, /purely technical choice, one the user never sees, stays a note or an assumption/);
  });

  it("asks for human hours and stages with record_estimate, before write_refinement", async () => {
    const prompt = await loadPrompt("better-refinement", { team: "Catalog" });

    assert.match(prompt.text, /`record_estimate`, when your tools include it, first: `write_refinement` \(a PBI\) and `write_result` \(a task\) refuse until it is recorded/);
    assert.ok(prompt.text.indexOf("- `record_estimate`") < prompt.text.indexOf("- `write_refinement`"));
    assert.match(prompt.text, /`human_hours`, .*without an agent.*`stages` for the stages still ahead.*the user's own hours/);
  });

  it("works on a task without a PBI: its goal, Azure DevOps only with the tools, write_result as the refinement", async () => {
    const prompt = await loadPrompt("better-refinement", { team: "Catalog" });

    assert.match(prompt.text, /Goal: everything needed for implementation is present and nothing blocks it/);
    assert.match(prompt.text, /has no PBI, parent or Azure DevOps item: never ask for one/);
    assert.match(prompt.text, /Read Azure DevOps only when your tools list it/);
    assert.match(prompt.text, /On a task you have no `write_refinement`: your `write_result` is the refinement/);
    assert.match(prompt.text, /a developer implementing the PBI or task alone, without an agent/);
  });
});
