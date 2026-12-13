import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ReadLog } from "../evidence/ReadLog";
import type { ItemRow } from "../models/ItemRow";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { refinementOutputs } from "./commitBetterRefinement";
import type { BetterRefinementDraft } from "./models/BetterRefinementDraft";
import { createRefinementTool } from "./refinementTool";
import { refinementTaskOf } from "./refinementTaskOf";

const MODEL = { model: "gpt-6.1-sol", effort: "high" };
const PBI = [{ source: "S0", ref: "PBI-33693 description", note: "the question only the user answers" }];
const userQuestion = { assignee: "user", kind: "question" } as CreatedTask;
const extra = { agent: "refinement", docsRead: [], documented: new Map<string, string>(), docsVault: "vault", stoppedEarly: false };

type Input = Parameters<ReturnType<typeof createRefinementTool>["handler"]>[0];

async function savedRefinement(): Promise<NonNullable<BetterRefinementDraft["refinement"]>> {
  const draft: BetterRefinementDraft = { refinement: null, captures: [], pages: [] };
  const input = {
    summary: "The report shows a raw key.", scope_in: ["Report"], scope_out: [], ac_gaps: [], sources: [{ what: "PBI", evidence: PBI }], repos: [], affected_areas: [{ area: "Report", change: "column", evidence: PBI }],
    test_data: { applicable: false, given: [], missing: [], reason: "none needed" }, dependencies: [], blockers: [{ what: "Is the key real?", resolved_by: "new:1", evidence: PBI }], assumptions: [], relevant_docs: [], skills: [], relevant_pages: [],
    status: "complete", next_reason: "The premise must be checked first.",
  } as unknown as Input;

  await createRefinementTool(draft, new ReadLog("PBI-33693"), [], [userQuestion]).handler(input);

  return draft.refinement!;
}

function taskRow(data: unknown): ItemRow {
  return { id: "RT-33693-001", pbiId: 33693, vault: "vault", data } as unknown as ItemRow;
}

async function followUpData(task: ItemRow): Promise<Record<string, unknown>> {
  const outputs = refinementOutputs(refinementTaskOf(task), 8860, { refinement: await savedRefinement(), pages: [] }, { tasks: [userQuestion], taskIds: ["Q-33693-001"] }, extra);
  const items = outputs.find((output) => output.kind === "items")!.payload as { items: { data: Record<string, unknown> }[] };

  return items.items[0].data;
}

// KI-063: FX-313 was set to gpt-6.1-sol, but its refinement rerun RT-33693-002 (RUN-8873) ran on claude-opus-5.
describe("the refinement follow-up's model (KI-063)", () => {
  it("takes the model of the refinement task that hands its questions to the user", async () => {
    assert.deepEqual((await followUpData(taskRow({ runModel: MODEL }))).runModel, MODEL);
  });

  it("has none when the refinement task has none", async () => {
    assert.equal("runModel" in (await followUpData(taskRow({}))), false);
  });
});
