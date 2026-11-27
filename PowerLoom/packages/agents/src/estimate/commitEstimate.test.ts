import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import { commitEstimate } from "./commitEstimate";
import type { EstimateDraft } from "./models/EstimateDraft";

const estimate: EstimateDraft = { humanHours: 6, agentHours: 1.5, userHours: 0.5, stages: [{ stage: "implement", agentHours: 1.5, userHours: 0.5 }], complexity: 3, confidence: "medium", basis: "one report column" };
const step = { rootRunId: 40, stepKey: "estimate" };
const url = "http://powerloom.test";

describe("commitEstimate", () => {
  it("sends the estimate of a task with a PBI as one journaled step", async () => {
    const { steps, fetcher } = fakePowerLoom({ lines: ["PBI-7 estimate"] });

    await commitEstimate(url, step, { pbiId: 7, taskId: "RT-7-001", runId: 41, agent: "better-refinement" }, estimate, fetcher);

    assert.deepEqual(steps, [{ runId: 41, rootRunId: 40, stepKey: "estimate", outputs: [{ kind: "estimate", payload: { pbiId: 7, taskId: "RT-7-001", agent: "better-refinement", humanHours: 6, agentHours: 1.5, userHours: 0.5, stages: [{ stage: "implement", agentHours: 1.5, userHours: 0.5 }], complexity: 3, confidence: "medium", basis: "one report column" } }] }]);
  });

  it("sends an estimate without stages with null user hours and stages", async () => {
    const { steps, fetcher } = fakePowerLoom();

    await commitEstimate(url, step, { pbiId: 7, taskId: "RT-7-001", runId: 41, agent: "planning" }, { ...estimate, userHours: null, stages: null }, fetcher);

    const payload = steps[0].outputs[0].payload as { userHours: number | null; stages: unknown };
    assert.deepEqual({ userHours: payload.userHours, stages: payload.stages }, { userHours: null, stages: null });
  });

  it("names the task when the task has no PBI", async () => {
    const { steps, fetcher } = fakePowerLoom();

    await commitEstimate(url, step, { pbiId: null, taskId: "RT-001", runId: 41, agent: "better-refinement" }, estimate, fetcher);

    assert.equal((steps[0].outputs[0].payload as { pbiId: number | null }).pbiId, null);
    assert.equal((steps[0].outputs[0].payload as { taskId: string }).taskId, "RT-001");
  });

  it("sends nothing when the run recorded no estimate", async () => {
    const { steps, fetcher } = fakePowerLoom();

    await commitEstimate(url, step, { pbiId: null, taskId: "RT-001", runId: 41, agent: "better-refinement" }, null, fetcher);

    assert.equal(steps.length, 0);
  });

  it("fails the commit when PowerLoom refuses the estimate", async () => {
    const { fetcher } = fakePowerLoom({ refusal: { status: 404, detail: "RT-001 doesn't exist." } });

    await assert.rejects(commitEstimate(url, step, { pbiId: null, taskId: "RT-001", runId: 41, agent: "better-refinement" }, estimate, fetcher), /RT-001 doesn't exist/);
  });
});
