import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PlanDraft } from "./models/PlanDraft";
import type { PlanningFolder } from "./models/PlanningFolder";
import { createPlanTools } from "./planTools";

function toolNamed(tools: ReturnType<typeof createPlanTools>, name: string) {
  return tools.find((tool) => tool.name === name)!;
}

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
    const tool = toolNamed(createPlanTools(draft, () => folder, async (content) => [`Gap in ${content.plans[0].tasks[0].files[0]}`]), "write_plan");

    const saved = await tool.handler(input, {} as never);

    assert.equal(saved.isError, undefined);
    assert.deepEqual(draft.plan?.content.assumptions, ["Own assumption.", "Gap in Signals/Rules/Fall.ts"]);
  });

  it("saves the plan as it is when nothing is left out", async () => {
    const draft: PlanDraft = { plan: null };
    const tool = toolNamed(createPlanTools(draft, () => folder), "write_plan");

    await tool.handler(input, {} as never);

    assert.deepEqual(draft.plan?.content.assumptions, ["Own assumption."]);
  });
});

const QUICK_PLAN = ["---", "must_haves:", "  truths:", "    - \"Fall rule fires\"", "---", "<tasks>", "<task type=\"auto\">", "<name>Task 1: Fall rule</name>", "<files>Signals/Rules/Fall.ts</files>", "<done>Rule fires.</done>", "</task>", "</tasks>"].join("\n");
const quickFolder: PlanningFolder = {
  inspect: async () => { throw new Error("a quick plan has no planning inspect"); },
  read: async (path) => (path === "quick/260412-abc-fall/260412-abc-PLAN.md" ? QUICK_PLAN : null),
};

async function callPlanMode(tool: ReturnType<typeof toolNamed>, mode: string, reason = "Within the rubric.") {
  return tool.handler({ mode, reason }, {} as never);
}

describe("plan_mode (KI-039)", () => {
  it("records the mode on the draft", async () => {
    const draft: PlanDraft = { plan: null };
    const planMode = toolNamed(createPlanTools(draft, () => folder), "plan_mode");

    const result = await callPlanMode(planMode, "trivial");

    assert.equal(result.isError, undefined);
    assert.deepEqual(draft.mode, { level: "trivial", reason: "Within the rubric." });
  });

  it("raises the level and keeps the level chosen first in raisedFrom, also over two raises", async () => {
    const draft: PlanDraft = { plan: null };
    const planMode = toolNamed(createPlanTools(draft, () => folder), "plan_mode");

    await callPlanMode(planMode, "trivial");
    await callPlanMode(planMode, "medium", "Three files.");
    await callPlanMode(planMode, "large", "A migration.");

    assert.deepEqual(draft.mode, { level: "large", reason: "A migration.", raisedFrom: "trivial" });
  });

  it("refuses to lower the level and keeps the mode", async () => {
    const draft: PlanDraft = { plan: null };
    const planMode = toolNamed(createPlanTools(draft, () => folder), "plan_mode");

    await callPlanMode(planMode, "medium");
    const result = await callPlanMode(planMode, "trivial");

    assert.equal(result.isError, true);
    assert.match(result.text, /already medium; it is only raised, never lowered/);
    assert.deepEqual(draft.mode, { level: "medium", reason: "Within the rubric." });
  });

  it("takes the same level again as a replay: the reason is replaced and raisedFrom stays", async () => {
    const draft: PlanDraft = { plan: null };
    const planMode = toolNamed(createPlanTools(draft, () => folder), "plan_mode");

    await callPlanMode(planMode, "trivial");
    await callPlanMode(planMode, "medium");
    await callPlanMode(planMode, "medium", "Again.");

    assert.deepEqual(draft.mode, { level: "medium", reason: "Again.", raisedFrom: "trivial" });
  });

  it("drops a plan saved at the lower level when it raises the level", async () => {
    const draft: PlanDraft = { plan: null };
    const tools = createPlanTools(draft, () => quickFolder);

    await callPlanMode(toolNamed(tools, "plan_mode"), "medium");
    await toolNamed(tools, "write_plan").handler({ ...input, quick_task: "quick/260412-abc-fall" }, {} as never);
    await callPlanMode(toolNamed(tools, "plan_mode"), "large");

    assert.equal(draft.plan, null);
  });
});

describe("write_plan and the mode (KI-039)", () => {
  it("stores no mode without plan_mode: the large path as before", async () => {
    const draft: PlanDraft = { plan: null };

    await toolNamed(createPlanTools(draft, () => folder), "write_plan").handler(input, {} as never);

    assert.equal("mode" in (draft.plan?.content ?? {}), false);
  });

  it("stores the chosen mode of a large plan without a quick task", async () => {
    const draft: PlanDraft = { plan: null, mode: { level: "large", reason: "A migration." } };

    await toolNamed(createPlanTools(draft, () => folder), "write_plan").handler(input, {} as never);

    assert.deepEqual(draft.plan?.content.mode, { level: "large", reason: "A migration." });
  });

  it("stores a medium plan from its quick task, with the mode and the quick task folder", async () => {
    const draft: PlanDraft = { plan: null, mode: { level: "medium", reason: "Four files.", raisedFrom: "trivial" } };

    const saved = await toolNamed(createPlanTools(draft, () => quickFolder), "write_plan").handler({ ...input, quick_task: ".planning/quick/260412-abc-fall/" }, {} as never);

    assert.equal(saved.isError, undefined);
    assert.deepEqual(draft.plan?.content.mode, { level: "medium", reason: "Four files.", raisedFrom: "trivial", quickTask: ".planning/quick/260412-abc-fall" });
    assert.deepEqual(draft.plan?.content.plans.map((plan) => [plan.id, plan.phase]), [["260412-abc", "quick"]]);
  });

  it("refuses a trivial or medium plan without a quick task, and a quick task that is not a quick folder", async () => {
    const draft: PlanDraft = { plan: null, mode: { level: "trivial", reason: "One file." } };
    const writePlan = toolNamed(createPlanTools(draft, () => quickFolder), "write_plan");

    const missing = await writePlan.handler(input, {} as never);
    const outside = await writePlan.handler({ ...input, quick_task: "quick/../phases" }, {} as never);

    assert.match(missing.text, /^Not saved: a trivial plan needs quick_task/);
    assert.match(outside.text, /^Not saved: a trivial plan needs quick_task/);
    assert.equal(draft.plan, null);
  });

  it("refuses a quick task on a large plan", async () => {
    const draft: PlanDraft = { plan: null };

    const saved = await toolNamed(createPlanTools(draft, () => folder), "write_plan").handler({ ...input, quick_task: "quick/260412-abc-fall" }, {} as never);

    assert.equal(saved.isError, true);
    assert.match(saved.text, /quick_task belongs to a trivial or medium plan/);
    assert.equal(draft.plan, null);
  });
});
