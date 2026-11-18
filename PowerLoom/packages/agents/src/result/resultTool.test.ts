import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ReadLog } from "../evidence/ReadLog";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { z } from "zod";
import { RESULT_TOOL, createResultTool } from "./resultTool";
import { RunResult } from "./RunResult";

function toolWithLog() {
  const log = new ReadLog("Task AT-1: the question");
  const source = log.add("The vendor shows as a raw key in VendorList.");
  const result = new RunResult();
  const tool = createResultTool(result, log);

  return { result, tool, source };
}

describe(RESULT_TOOL, () => {
  const RESULT_INPUT = z.object(createResultTool(new RunResult(), new ReadLog("x")).input);

  it("records the latest call as the run's result", async () => {
    const { result, tool } = toolWithLog();

    await tool.handler({ status: "partial", body: "First try", evidence: [] });
    const reply = await tool.handler({ status: "complete", body: "# Done\n\nThe key is shown.", data: { answer: "yes" }, evidence: [] });

    assert.equal(reply.text, "Result recorded (complete).");
    assert.equal(result.isWritten, true);
    assert.deepEqual(result.latest, { status: "complete", body: "# Done\n\nThe key is shown.", data: { answer: "yes" }, evidence: [], waitingFor: [] });
  });

  it("keeps the existing items a result waits for and refuses what isn't an item id", async () => {
    const { result, tool } = toolWithLog();

    await tool.handler(RESULT_INPUT.parse({ status: "blocked", body: "Waits for the plan's approval", waiting_for: ["Q-30474-004"] }));

    assert.deepEqual(result.latest?.waitingFor, ["Q-30474-004"]);
    assert.equal(RESULT_INPUT.safeParse({ status: "blocked", body: "x", waiting_for: ["the approval question"] }).success, false);
  });

  it("takes new:<n> of a task or hand-off made earlier in the run and refuses one not made yet", async () => {
    const result = new RunResult();
    const tool = createResultTool(result, new ReadLog("x"), [{ title: "Grant DevHub access" } as CreatedTask]);

    const refused = await tool.handler(RESULT_INPUT.parse({ status: "blocked", body: "Waits for access", waiting_for: ["new:2"] }));
    await tool.handler(RESULT_INPUT.parse({ status: "blocked", body: "Waits for access", waiting_for: ["new:1", "Q-30474-004"] }));

    assert.equal(refused.isError, true);
    assert.match(refused.text, /new:2 is not a task or hand-off made earlier in this run \(1 so far\)/);
    assert.deepEqual(result.latest?.waitingFor, ["new:1", "Q-30474-004"]);
  });

  it("waits for the ids written for its new:<n> once the run commits", () => {
    const result = new RunResult();

    result.record({ status: "blocked", body: "Waits", data: null, evidence: [], waitingFor: ["new:1", "Q-30474-004", "new:3"] });
    result.resolveCreated(["HT-30474-001"]);

    assert.deepEqual(result.latest?.waitingFor, ["HT-30474-001", "Q-30474-004"]);
  });

  it("refuses evidence the run never read and keeps the earlier result", async () => {
    const { result, tool, source } = toolWithLog();

    await tool.handler({ status: "complete", body: "Good", evidence: [{ source, ref: "VendorList.tsx", note: "raw key" }] });
    const reply = await tool.handler({ status: "complete", body: "Bad", evidence: [{ source: "S99", ref: "Nowhere.ts", note: "made up" }] });

    assert.match(reply.text, /Result not recorded/);
    assert.equal(reply.isError, true);
    assert.match(reply.text, /S99, which this run never read/);
    assert.equal(result.latest?.body, "Good");
  });

  it("refuses complete while a writer's output is missing, and takes partial", async () => {
    const result = new RunResult();
    const tool = createResultTool(result, new ReadLog("x"), [], () => "The guide isn't ready.");
    const complete = await tool.handler({ status: "complete", body: "# Done", evidence: [] });
    const partial = await tool.handler({ status: "partial", body: "# Not yet", evidence: [] });

    assert.equal(complete.isError, true);
    assert.match(complete.text, /The guide isn't ready\./);
    assert.equal(partial.isError, undefined);
    assert.equal(result.latest?.status, "partial");
  });

  it("refuses to wait for an item that is done already, and keeps waiting for the open one and what the run made", async () => {
    const result = new RunResult();
    const asked: string[][] = [];
    const closedOf = async (ids: string[]) => (asked.push(ids), ids.includes("HT-26885-003") ? [{ id: "HT-26885-003", status: "done" }] : []);
    const tool = createResultTool(result, new ReadLog("x"), [{ title: "Ask the team" } as CreatedTask], () => null, closedOf);

    const refused = await tool.handler(RESULT_INPUT.parse({ status: "blocked", body: "Waiting for HT-26885-003", waiting_for: ["HT-26885-003"] }));
    const kept = await tool.handler(RESULT_INPUT.parse({ status: "blocked", body: "Waiting for Q-26885-001", waiting_for: ["Q-26885-001", "new:1"] }));

    assert.equal(refused.isError, true);
    assert.match(refused.text, /waiting_for HT-26885-003 is done already, so there is nothing to wait for/);
    assert.equal(kept.isError, undefined);
    assert.deepEqual(result.latest?.waitingFor, ["Q-26885-001", "new:1"]);
    assert.deepEqual(asked, [["HT-26885-003"], ["Q-26885-001"]]);
  });

  it("takes an earlier call naming a closed item again on resume: the settlement releases the task instead", async () => {
    const result = new RunResult();
    const tool = createResultTool(result, new ReadLog("x"), [], () => null, async (ids) => ids.map((id) => ({ id, status: "done" })));

    const replayed = await tool.replayHandler!(RESULT_INPUT.parse({ status: "blocked", body: "Waits", waiting_for: ["HT-26885-003"] }));

    assert.equal(replayed.isError, undefined);
    assert.deepEqual(result.latest?.waitingFor, ["HT-26885-003"]);
  });

  it("starts without a result", () => {
    const result = new RunResult();

    assert.equal(result.isWritten, false);
    assert.equal(result.latest, null);
  });

  it("stores the long parts under a Details heading after the short body (KI-021)", async () => {
    const { result, tool } = toolWithLog();

    await tool.handler({ status: "complete", body: "Built and handed over.", details: "| Criterion | Met |\n|---|---|\n| 1 | yes |", evidence: [] });

    assert.equal(result.latest?.body, "Built and handed over.\n\n## Details\n\n| Criterion | Met |\n|---|---|\n| 1 | yes |");
  });

  it("refuses a blocked result whose body is a page long and says to move the logs into details", async () => {
    const { result, tool } = toolWithLog();
    const body = Array.from({ length: 20 }, (_, line) => `restore log line ${line}`).join("\n");

    const reply = await tool.handler({ status: "blocked", body, evidence: [] });

    assert.equal(reply.isError, true);
    assert.match(reply.text, /Move the logs, the acceptance table and the evidence into details/);
    assert.equal(result.isWritten, false);
  });

  it("takes a short blocked body with its logs in details", async () => {
    const { result, tool } = toolWithLog();
    const logs = Array.from({ length: 20 }, (_, line) => `restore log line ${line}`).join("\n");

    const reply = await tool.handler({ status: "blocked", body: "Build blocked: restore fails.\nError: MSB3202\nRun the restore on the host.", details: logs, evidence: [] });

    assert.equal(reply.text, "Result recorded (blocked).");
    assert.equal(result.latest?.body.startsWith("Build blocked: restore fails."), true);
  });
});
