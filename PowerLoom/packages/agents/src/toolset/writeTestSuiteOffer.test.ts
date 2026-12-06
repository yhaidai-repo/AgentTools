import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it, type TestContext } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { WRITE_TEST_SUITE_INTEGRATION } from "../testSuite/writeTestSuiteIntegration";
import { agentOf } from "../userActions/testing/grantedUserAction";
import { runToolsetOf } from "./catalog/everyTool";
import { dbAnswering, depsOf } from "./catalog/standIns";

const WRITERS = ["testSuite_add", "testSuite_update", "testSuite_retire"];

interface ApiCall {
  url: string;
  body: Record<string, unknown>;
}

// PowerLoom's API as far as the writers reach it: it records each call and answers that the case was added.
async function apiRecording(test: TestContext, calls: ApiCall[]): Promise<string> {
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    let text = "";

    request.on("data", (chunk) => { text += chunk; });
    request.on("end", () => {
      calls.push({ url: request.url ?? "", body: JSON.parse(text) });
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ path: "test-cases/Repo/lists.md", id: "CASE-007", change: "added" }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  test.after(() => new Promise<void>((resolve) => server.close(() => resolve())));

  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function withGrant(agent: AgentDefinition, on: boolean): AgentDefinition {
  return { ...agent, capabilities: { ...agent.capabilities, integrations: { ...agent.capabilities.integrations, [WRITE_TEST_SUITE_INTEGRATION]: on } } };
}

async function toolsetOf(agent: AgentDefinition, powerloomUrl = "http://powerloom", isAgentSession = false) {
  const deps = depsOf({ db: dbAnswering([{ name: "work", removedAt: null }]), powerloomUrl });

  return runToolsetOf(agent, "test", { docsRoot: "/vaults/work", writers: [], isAgentSession }, deps);
}

describe("the write test cases grant", () => {
  it("is off by default for every agent but Autotest, a shared switch with its own entry in Tools", () => {
    const on = AGENT_DEFAULTS.filter((agent) => agent.capabilities.integrations[WRITE_TEST_SUITE_INTEGRATION] === true).map((agent) => agent.id);
    const spec = agentOf("autotest").integrationSpecs.find((entry) => entry.key === WRITE_TEST_SUITE_INTEGRATION);

    assert.deepEqual(on, ["autotest"]);
    assert.equal(agentOf("planning").capabilities.integrations[WRITE_TEST_SUITE_INTEGRATION], undefined);
    assert.equal(spec?.label, "Write test cases");
    assert.equal(spec?.owner, undefined);
  });
});

describe("testSuite_add, testSuite_update and testSuite_retire in a run's tools", () => {
  it("are given to an agent with the grant, listed under the grant's name, in their run form", async () => {
    const toolset = await toolsetOf(agentOf("autotest"));
    const tools = toolset.tools("first message").filter((tool) => WRITERS.includes(tool.name));
    const offered = toolset.offered.filter((tool) => WRITERS.includes(tool.name));

    assert.deepEqual(offered.map((tool) => [tool.name, tool.source, tool.annotations]), WRITERS.map((name) => [name, "Write test cases", { readOnly: false }]));
    assert.deepEqual(Object.keys(tools.find((tool) => tool.name === "testSuite_add")!.input), ["repo", "feature", "featureNotes", "title", "criterion", "source", "steps", "data", "expected"]);
    assert.equal("activate" in tools.find((tool) => tool.name === "testSuite_update")!.input, false);
    assert.equal("basedOn" in tools.find((tool) => tool.name === "testSuite_update")!.input, true);
  });

  it("save an agent's case through PowerLoom's API as a Draft with origin agent, in the run's docs vault, without a test run", async (t) => {
    const calls: ApiCall[] = [];
    const toolset = await toolsetOf(agentOf("autotest"), await apiRecording(t, calls));
    const add = toolset.tools("first message").find((tool) => tool.name === "testSuite_add")!;

    const result = await add.handler({ repo: "Repo", feature: "lists", title: "Open the list", criterion: "The list opens", source: "PBI-7 AC 1", steps: ["Open Reviews"], expected: "the list shows" });

    assert.equal(result.isError, undefined);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "/api/vaults/work/test-cases/add");
    assert.deepEqual([calls[0].body.repo, calls[0].body.draft, calls[0].body.origin], ["Repo", true, "agent"]);
  });

  it("refuse a repo the run doesn't test, and send nothing", async (t) => {
    const calls: ApiCall[] = [];
    const toolset = await toolsetOf(agentOf("autotest"), await apiRecording(t, calls));
    const retire = toolset.tools("first message").find((tool) => tool.name === "testSuite_retire")!;

    const result = await retire.handler({ repo: "Other", id: "CASE-001", reason: "a duplicate" });

    assert.equal(result.isError, true);
    assert.match(result.text, /Other is not a repo this run tests; name one of: Repo\./);
    assert.deepEqual(calls, []);
  });

  it("are not given to an agent without the grant, nor in an agent session", async () => {
    const without = await toolsetOf(withGrant(agentOf("autotest"), false));
    const session = await toolsetOf(agentOf("autotest"), "http://powerloom", true);

    assert.equal(without.offered.some((tool) => WRITERS.includes(tool.name)), false);
    assert.equal(session.offered.some((tool) => WRITERS.includes(tool.name)), false);
  });
});
