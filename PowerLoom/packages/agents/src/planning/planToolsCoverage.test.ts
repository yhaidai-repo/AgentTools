import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PlanDraft } from "./models/PlanDraft";
import type { PlanningFolder } from "./models/PlanningFolder";
import { createPlanTools } from "./planTools";

const INSPECT = {
  schema_version: 1,
  phases: [{ dir: "01-x", phase_id: "01", plans: [{ id: "01-01", file: "01-01-PLAN.md", wave: 1, tasks: [{ name: "Task 1", plannedFiles: ["Signals/Rules/Fall.ts"] }] }] }],
  requirements: [],
};

const folder: PlanningFolder = { inspect: async () => INSPECT, read: async () => "" };
const input = { summary: "Adds the fall rule.", checker_verdict: "passed", checker_issues: [], assumptions: ["Own assumption."] };

describe("write_plan and the coverage of the repo's commands (KI-020)", () => {
  it("adds what the repo's commands leave out of the plan to the plan's assumptions, after the agent's own", async () => {
    const draft: PlanDraft = { plan: null };
    const [tool] = createPlanTools(draft, () => folder, async (content) => [`Gap in ${content.plans[0].tasks[0].files[0]}`]);

    const saved = await tool.handler(input, {} as never);

    assert.equal(saved.isError, undefined);
    assert.deepEqual(draft.plan?.content.assumptions, ["Own assumption.", "Gap in Signals/Rules/Fall.ts"]);
  });

  it("saves the plan as it is when nothing is left out", async () => {
    const draft: PlanDraft = { plan: null };
    const [tool] = createPlanTools(draft, () => folder);

    await tool.handler(input, {} as never);

    assert.deepEqual(draft.plan?.content.assumptions, ["Own assumption."]);
  });
});
