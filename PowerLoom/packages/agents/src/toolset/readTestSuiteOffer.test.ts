import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { AUTOTEST_INTEGRATION } from "../autotest/AutotestWriter";
import { READ_TEST_SUITE_INTEGRATION } from "../testSuite/readTestSuiteIntegration";
import { agentOf } from "../userActions/testing/grantedUserAction";
import { runToolsetOf } from "./catalog/everyTool";
import { dbAnswering, depsOf } from "./catalog/standIns";

const NOTE = ["# Test cases", "", "### CASE-001 Open the list", "> **Active** · agent · Created: 2026-12-03", "- Criterion: The list opens", "- Source: PBI-1 AC 1", "- Data: none", "- Steps:", "  1. Open Reviews", "- Expected: the list shows", "- Last result: none"].join("\n");

// A vaults root with the run's vault "work", whose test cases note is of the repo "Repo" the run opens (runToolsetOf).
async function vaultWithCases(test: TestContext): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "test-suite-run-"));
  const prior = process.env.VAULTS_DIR;

  await mkdir(join(root, "work", "test-cases", "Repo"), { recursive: true });
  await writeFile(join(root, "work", "test-cases", "Repo", "reviews.md"), NOTE);

  process.env.VAULTS_DIR = root;
  test.after(async () => {
    if (prior === undefined) delete process.env.VAULTS_DIR;
    else process.env.VAULTS_DIR = prior;

    await rm(root, { recursive: true, force: true });
  });

  return join(root, "work");
}

async function toolsetOf(agent: AgentDefinition, docsRoot: string) {
  return runToolsetOf(agent, "test", { docsRoot, writers: [] }, depsOf({ db: dbAnswering([{ name: "work", removedAt: null }]) }));
}

describe("the read test cases grant", () => {
  it("is on by default for Autotest only, a shared switch with its own entry in Tools", () => {
    const on = AGENT_DEFAULTS.filter((agent) => agent.capabilities.integrations[READ_TEST_SUITE_INTEGRATION] === true).map((agent) => agent.id);
    const spec = agentOf("autotest").integrationSpecs.find((entry) => entry.key === READ_TEST_SUITE_INTEGRATION);

    assert.deepEqual(on, ["autotest"]);
    assert.equal(spec?.label, "Read test cases");
    assert.equal(spec?.owner, undefined);
  });

  it("gives Autotest the option for the cases one regression run replays", () => {
    const autotest = agentOf("autotest");

    assert.equal(autotest.options.maxRegressionCasesPerRun, 12);
    assert.deepEqual(autotest.optionSpecs.filter((spec) => spec.key === "maxRegressionCasesPerRun").map((spec) => [spec.min, spec.max, spec.default]), [[1, 50, 12]]);
    assert.equal(autotest.capabilities.integrations[AUTOTEST_INTEGRATION], true);
  });
});

describe("testSuite_read in a run's tools", () => {
  it("is given to an agent with the grant, listed under the grant's name, and reads the cases of the repo the run opened", async (t) => {
    const toolset = await toolsetOf(agentOf("autotest"), await vaultWithCases(t));
    const reader = toolset.tools("first message").find((tool) => tool.name === "testSuite_read")!;

    const { text } = await reader.handler({});

    assert.deepEqual(toolset.offered.filter((tool) => tool.name === "testSuite_read").map((tool) => [tool.source, tool.annotations]), [["Read test cases", { readOnly: true }]]);
    assert.deepEqual(Object.keys(reader.input), ["features", "status", "lastResult", "ids", "search"]);
    assert.match(text, /# Repo\/reviews \(test-cases\/Repo\/reviews\.md\)/);
    assert.match(text, /### CASE-001 Open the list/);
    assert.match(text, /Version of CASE-001: [0-9a-f]{12}/);
  });

  it("is not given to an agent without the grant", async (t) => {
    const autotest = agentOf("autotest");
    const without = { ...autotest, capabilities: { ...autotest.capabilities, integrations: { ...autotest.capabilities.integrations, [READ_TEST_SUITE_INTEGRATION]: false } } };
    const toolset = await toolsetOf(without, await vaultWithCases(t));

    assert.equal(toolset.offered.some((tool) => tool.name === "testSuite_read"), false);
  });
});

describe("Autotest's regression option", () => {
  it("is not on Demonstration, which copies Autotest's options", () => {
    const demonstration = agentOf("demonstration");

    assert.equal("maxRegressionCasesPerRun" in demonstration.options, false);
    assert.equal(demonstration.optionSpecs.some((spec) => spec.key === "maxRegressionCasesPerRun"), false);
  });
});
