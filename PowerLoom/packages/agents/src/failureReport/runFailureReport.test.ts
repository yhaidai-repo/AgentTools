import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_REPORTS_PER_RUN, reportFailureAction, type NewFailureReport } from "@powerloom/core";
import { runToolOf } from "../testing/runToolOf";
import { runToolsOf } from "../toolset/catalog/everyTool";
import { depsOf } from "../toolset/catalog/standIns";
import { agentOf } from "../userActions/testing/grantedUserAction";

const failure = { kind: "source_unreachable", tool: "search_web", target: "searxng", saw: "google and bing did not respond; 0 results", workaround: "other_tool", instead: "used native WebSearch", impact: "none" };
const RUN_OF_REPORT = { vault: "work", origin: "run", agentId: "better-research", actor: null, runId: 42, taskId: "TT-7-001", pbiId: 7 };

function storeOf(add: (report: NewFailureReport) => Promise<number>) {
  const db = { insert: () => ({ values: (report: NewFailureReport) => ({ returning: async () => [{ id: await add(report) }] }) }) };

  return depsOf({ db });
}

function memoryDeps() {
  const reports: NewFailureReport[] = [];

  return { reports, deps: storeOf(async (report) => reports.push(report)) };
}

function toolOn(deps: unknown) {
  return runToolOf(reportFailureAction, { deps, agent: agentOf("better-research"), runId: 42 });
}

describe("failure_report in a run", () => {
  it("is a tool of every agent's run, with the run's input", async () => {
    const tool = (await runToolsOf(agentOf("planning"), "planning")).find((entry) => entry.name === "failure_report")!;

    assert.deepEqual(Object.keys(tool.input), ["kind", "tool", "target", "saw", "workaround", "instead", "impact"]);
    assert.match(tool.description, new RegExp(`Up to ${MAX_REPORTS_PER_RUN} per run\\.$`));
  });

  it("records the failure with who reported it from the run, also of a tool that isn't PowerLoom's, and answers with the id", async () => {
    const { deps, reports } = memoryDeps();

    const result = await toolOn(deps).handler(failure);

    assert.equal(result.text, "Recorded as FR-1. Go on; name the gap in your result if there is one.");
    assert.deepEqual(reports, [{ ...RUN_OF_REPORT, ...failure }]);
  });

  it("stores missing optional fields as null", async () => {
    const { deps, reports } = memoryDeps();

    await toolOn(deps).handler({ ...failure, tool: undefined, instead: undefined });

    assert.equal(reports[0].tool, null);
    assert.equal(reports[0].instead, null);
  });

  it("refuses a second report of the same cause and names the first", async () => {
    const { deps, reports } = memoryDeps();
    const tool = toolOn(deps);

    await tool.handler(failure);
    const result = await tool.handler({ ...failure, target: "SearXNG", saw: "again" });

    assert.equal(result.text, "Already reported as FR-1.");
    assert.equal(reports.length, 1);
  });

  it("keeps different causes apart", async () => {
    const { deps, reports } = memoryDeps();
    const tool = toolOn(deps);

    await tool.handler(failure);
    await tool.handler({ ...failure, kind: "tool_error" });
    await tool.handler({ ...failure, tool: "WebFetch" });

    assert.equal(reports.length, 3);
  });

  it("stops at the run's cap", async () => {
    const { deps, reports } = memoryDeps();
    const tool = toolOn(deps);

    for (let index = 0; index < MAX_REPORTS_PER_RUN; index++) {
      await tool.handler({ ...failure, target: `host-${index}` });
    }

    const result = await tool.handler({ ...failure, target: "one-too-many" });

    assert.equal(reports.length, MAX_REPORTS_PER_RUN);
    assert.match(result.text, /Report limit reached \(20\)/);
  });

  it("answers with text, not an error, when the report can't be stored", async (test) => {
    test.mock.method(console, "error", () => {});

    const result = await toolOn(storeOf(async () => { throw new Error("connection refused"); })).handler(failure);

    assert.equal(result.text, "Could not record the report (connection refused). Name the failure in your result.");
    assert.notEqual(result.isError, true);
  });

  it("counts a report that failed to store as not reported, so a retry can succeed", async (test) => {
    test.mock.method(console, "error", () => {});
    let fail = true;
    const tool = toolOn(storeOf(async () => { if (fail) { throw new Error("down"); } return 7; }));

    await tool.handler(failure);
    fail = false;
    const result = await tool.handler(failure);

    assert.match(result.text, /^Recorded as FR-7/);
  });
});
