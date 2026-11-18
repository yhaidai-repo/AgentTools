import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { commitRelevantPages } from "../relevantPages";
import { commitResult } from "../result/commitResult";
import { saveTestCases } from "../testCases/saveTestCases";
import { commitRunOutputs } from "./commitRunOutputs";
import { fakePowerLoom } from "./fakePowerLoom";
import { recommendPbiSkills } from "./recommendPbiSkills";
import { saveAgentNote } from "./saveAgentNote";

const url = "http://powerloom.test";

describe("the run outputs the runner sends", () => {
  it("send a journaled step with its root run and step key, and a replacing output with neither", async () => {
    const { steps, fetcher } = fakePowerLoom();

    await commitRunOutputs(url, 7, { rootRunId: 5, stepKey: "plan" }, [{ kind: "plan", payload: {} }], fetcher);
    await commitRunOutputs(url, 0, null, [{ kind: "work-branch", payload: { adoId: 1, branch: "b" } }], fetcher);

    assert.deepEqual(steps.map((step) => [step.runId, step.rootRunId, step.stepKey]), [[7, 5, "plan"], [0, null, null]]);
  });

  it("fail the commit with PowerLoom's reason when it refuses a step", async () => {
    const { fetcher } = fakePowerLoom({ refusal: { status: 409, detail: "Review 7 is closed; publication refused." } });

    await assert.rejects(commitRunOutputs(url, 7, { rootRunId: 5, stepKey: "review" }, [{ kind: "review-comments", payload: {} }], fetcher), /review-comments.*Review 7 is closed; publication refused\./);
  });

  it("name the result line PowerLoom answered, and send nothing for a run without a result", async () => {
    const { steps, fetcher } = fakePowerLoom({ lines: ["result: complete"] });
    const target = { runId: 9, taskId: "RT-7-001", pbiId: 7, agent: "planning" };
    const result = { status: "complete" as const, body: "Done.", data: null, evidence: [], waitingFor: [] };

    assert.equal(await commitResult(url, { rootRunId: 9, stepKey: "result" }, target, result, fetcher), "result: complete");
    assert.equal(await commitResult(url, { rootRunId: 9, stepKey: "result" }, target, null, fetcher), null);
    assert.deepEqual(steps[0].outputs[0].payload, { taskId: "RT-7-001", pbiId: 7, agent: "planning", status: "complete", body: "Done.", data: null, evidence: null });
    assert.equal(steps.length, 1);
  });

  it("send a PBI's recommended skills, its pages and its test cases as outputs of no run", async () => {
    const { steps, fetcher } = fakePowerLoom({ results: [{ saved: true }] });

    assert.equal(await recommendPbiSkills(url, 7, [{ name: "s1", reason: "r" }], fetcher), true);
    await commitRelevantPages(url, 7, [{ url: "https://x/wiki/spaces/A/pages/12/Page+One", why: "w" }], "refinement", fetcher);
    await commitRelevantPages(url, 7, [], "refinement", fetcher);
    await saveTestCases(url, 7, [{ adoId: 1, title: "A", state: "Ready", priority: null, rev: 2, stepsMd: "s", parameters: null }], fetcher);

    assert.deepEqual(steps.map((step) => [step.runId, step.rootRunId, step.outputs[0].kind]), [[0, null, "pbi-skills"], [0, null, "pbi-pages"], [0, null, "test-cases"]]);
    assert.deepEqual(steps[1].outputs[0].payload, { adoId: 7, pages: [{ url: "https://x/wiki/spaces/A/pages/12/Page+One", title: "Page One", why: "w", by: "refinement" }] });
  });

  it("upload an agent's notes through the PBI's attachment endpoint with the agent origin", async () => {
    let seen: { url: string; origin: FormDataEntryValue | null; sourceUrl: FormDataEntryValue | null } | null = null;
    const fetcher = (async (input: Request) => {
      const form = await input.formData();

      seen = { url: new URL(input.url).pathname, origin: form.get("origin"), sourceUrl: form.get("sourceUrl") };

      return new Response(JSON.stringify({ ids: [4], refs: ["ATT-4"] }), { status: 200, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;

    const saved = await saveAgentNote(url, 7, "https://example.test/page", { fileName: "notes.md", contentType: "text/markdown", bytes: Buffer.from("notes") }, fetcher);

    assert.deepEqual(saved, { ok: true, value: "ATT-4" });
    assert.deepEqual(seen, { url: "/api/pbis/7/attachments", origin: "agent", sourceUrl: "https://example.test/page" });
  });
});
