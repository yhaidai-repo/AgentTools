import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ReadLog } from "../evidence/ReadLog";
import { loadPrompt } from "../prompts";
import { readableResult } from "./commitBetterResearch";
import type { BetterResearchDraft } from "./models/BetterResearchDraft";
import type { BetterResearchResult } from "./models/BetterResearchResult";
import { createResultTool } from "./resultTool";
import { ResearchResultWriter } from "./ResearchResultWriter";
import { createResultTool as createRunResultTool } from "../result/resultTool";
import { RunResult } from "../result/RunResult";

type ResultInput = Parameters<ReturnType<typeof createResultTool>["handler"]>[0];

const EVIDENCE = [{ source: "S0", ref: "PBI 34881 description", note: "the symptom as reported" }];

function emptyDraft(): BetterResearchDraft {
  return { result: null, tasks: [], captures: [], pages: [] };
}

function resultInput(overrides: Record<string, unknown> = {}): ResultInput {
  return {
    question: "Why do expired catalog stay active?",
    conclusion: "The container's TTL is off, so expired catalog are never purged and never archived.",
    status: "complete",
    findings: [{ fact: "The grid shows catalog past their ExpirationDate", evidence: EVIDENCE, certainty: "verified" }],
    bug: { cause: "TTL off on account-catalog-expiration", premise_checked: "Stage, reported by QA", fix_alone_is_enough: "yes", fix_alone_reason: "Archiving already lowers the counter" },
    options: [],
    not_found: [],
    confidence: "medium",
    start_points: [],
    relevant_docs: [],
    relevant_pages: [],
    next_reason: "The cause is known; design can plan the fix.",
    ...overrides,
  } as ResultInput;
}

describe("write_research_result (Better Research)", () => {
  it("saves a result whose evidence the run read", async () => {
    const draft = emptyDraft();
    const tool = createResultTool(draft, new ReadLog("PBI 34881"));

    const saved = await tool.handler(resultInput());

    assert.equal(saved.text, "Research result saved (complete).");
    assert.equal(draft.result?.bug?.fixAloneIsEnough, "yes");
    assert.equal(draft.result?.nextReason, "The cause is known; design can plan the fix.");
  });

  it("rejects evidence the run never read and not_found without where it looked", async () => {
    const draft = emptyDraft();
    const tool = createResultTool(draft, new ReadLog("PBI 34881"));
    const invented = [{ fact: "CreditDbMigrator runs at startup", evidence: [{ source: "S3", ref: "Catalog/Program.cs", note: "assumed" }], certainty: "verified" }];

    const result = await tool.handler(resultInput({ status: "not_found", findings: invented }));

    assert.equal(result.isError, true);
    assert.match(result.text, /cites S3, which this run never read/);
    assert.match(result.text, /status not_found needs not_found/);
    assert.equal(draft.result, null);
  });
});

describe("readableResult", () => {
  it("keeps the fields today's readers show and folds the bug, options and not-found into findings", () => {
    const result: BetterResearchResult = {
      question: "q",
      conclusion: "c",
      status: "complete",
      findings: [{ fact: "Archiving lowers totalActive", evidence: EVIDENCE, certainty: "inferred" }],
      bug: { cause: "TTL off", premiseChecked: "Stage", fixAloneIsEnough: "yes", fixAloneReason: "archiving exists" },
      options: [{ option: "Set defaultTtl -1", pros: "one line", cons: "", evidence: EVIDENCE }],
      notFound: [{ what: "A backfill", looked: "deployments/ notes" }],
      confidence: "high",
      startPoints: [{ location: "Catalog/infra/cosmos.bicep", why: "TTL setting" }],
      relevantDocs: [],
      nextReason: "none needed",
    };

    const readable = readableResult(result);

    assert.deepEqual(readable.findings, [
      "Archiving lowers totalActive (inferred)",
      "Cause: TTL off",
      "Premise checked: Stage",
      "Fixing the cause alone is enough: yes – archiving exists",
      "Option: Set defaultTtl -1. Pros: one line. Cons: –",
      "Not found: A backfill (looked: deployments/ notes)",
    ]);
    assert.equal(readable.evidence.length, 2);
    assert.deepEqual(readable.codeRefs, result.startPoints);
  });
});

describe("better-research prompt", () => {
  it("starts with the shared framework and records both versions", async () => {
    const prompt = await loadPrompt("better-research", { team: "Catalog" });

    assert.equal(prompt.version, "v8+framework.v18");
    assert.match(prompt.text, /^## How you work/);
    assert.match(prompt.text, /You are Better Research of the Catalog team/);
  });
});

describe("write_result of a research run", () => {
  function runTools() {
    const writer = new ResearchResultWriter();
    const log = new ReadLog("PBI 34881");
    const writeResearch = writer.tools(log)[0];
    const writeResult = createRunResultTool(new RunResult(), log, [], () => writer.completionProblem());

    return { writer, writeResearch, writeResult };
  }

  it("refuses complete while no research result is saved, and says which tool to call first", async () => {
    const { writeResult } = runTools();

    const refused = await writeResult.handler({ status: "complete", body: "Done", evidence: [] });

    assert.equal(refused.isError, true);
    assert.match(refused.text, /Call write_research_result first, then write_result\./);
  });

  it("accepts complete once the research result is saved, so the refusal and the hold agree", async () => {
    const { writer, writeResearch, writeResult } = runTools();

    await writeResearch.handler(resultInput());

    const accepted = await writeResult.handler({ status: "complete", body: "Done", evidence: [] });

    assert.equal(accepted.text, "Result recorded (complete).");
    assert.equal(writer.completionProblem(), null);
    assert.equal(writer.settlement(), null);
  });

  it("does not refuse blocked or partial, which the hold does not catch either", async () => {
    const { writer, writeResult } = runTools();

    const blocked = await writeResult.handler({ status: "blocked", body: "Needs access\n- the Stage login", evidence: [] });
    const partial = await writeResult.handler({ status: "partial", body: "So far", evidence: [] });

    assert.equal(blocked.isError, undefined);
    assert.equal(partial.isError, undefined);
    assert.equal(writer.settlement()?.kind, "missing");
  });
});
