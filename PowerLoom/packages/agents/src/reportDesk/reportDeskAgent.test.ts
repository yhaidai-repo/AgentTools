import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { defineTool } from "@agenttools/runtime";
import { actionToolName, reportFailureAction } from "@powerloom/core";
import { AGENT_DEFAULTS } from "../agentDefaults";
import type { TaskContext } from "../models/TaskContext";
import { loadAgentPrompt } from "../prompts";
import { runToolsetOf } from "../toolset/catalog/everyTool";
import { grantedWriters } from "../toolset/AgentToolset";
import type { RunWriter } from "../toolset/models/RunWriter";
import { REPORT_DESK_INTEGRATION, ReportDeskWriter } from "./ReportDeskWriter";

const agent = definitionOf("report-desk");
const FAILURE_REPORT = actionToolName(reportFailureAction.name);
const RUN_TOOLS = ["draft_reply", "list_docs", "propose_record", "read_doc", "search_docs", "write_result", FAILURE_REPORT].sort();

function definitionOf(id: string): AgentDefinition {
  return AGENT_DEFAULTS.find((definition) => definition.id === id)!;
}

// The tools of a run as the generic executor opens them, with every integration a vault can have connected (stand-in services): what the
// run gets, and what the Tools tab lists for it.
async function toolNamesOfRun(definition: AgentDefinition, kind: string, writers?: RunWriter[]) {
  const toolset = await runToolsetOf(definition, kind, writers ? { writers } : {});

  return { given: toolset.tools("first message").map((tool) => tool.name).sort(), offered: toolset.offered.map((tool) => tool.name).sort() };
}

function writerOf(toolName: string, sharedTools?: string[]): RunWriter {
  const tool = defineTool({ name: toolName, description: toolName, input: {}, handler: async () => ({ text: "" }) });

  return { integration: toolName, tools: () => [tool], commit: async () => [], ...(sharedTools ? { sharedTools: () => sharedTools } : {}) };
}

describe("the report desk agent", () => {
  it("ships disabled and unscheduled, for problem-report tasks, with no web and no other agent", () => {
    assert.deepEqual(
      [agent.label, agent.enabled, agent.schedule, agent.handles, agent.canAssign, agent.limits, agent.capabilities.webAccess],
      ["Report desk", false, null, ["problem-report"], [], { maxTurns: 30, timeoutMinutes: 15 }, false],
    );
  });

  it("is granted its own output tool and nothing else", () => {
    assert.deepEqual(agent.capabilities, { webAccess: false, integrations: { [REPORT_DESK_INTEGRATION]: true } });
    assert.equal(agent.integrationSpecs?.find((spec) => spec.key === REPORT_DESK_INTEGRATION)?.owner, "report-desk");
    assert.deepEqual(AGENT_DEFAULTS.filter((other) => other.capabilities.integrations?.[REPORT_DESK_INTEGRATION] === true).map((other) => other.id), ["report-desk"]);

    const writers = grantedWriters({ agent, deps: {} } as unknown as TaskContext, { kind: "problem-report" } as never);

    assert.deepEqual(writers.map((writer) => writer.constructor), [ReportDeskWriter]);
  });

  it("loads its prompt file, which names the fence, no hand-off and no framework", async () => {
    const prompt = await loadAgentPrompt("report-desk", { text: "", version: 0 }, { team: "Catalog" });

    assert.equal(prompt.version, "v1");
    assert.match(prompt.text, /<<external id=… source=problem-report>>/);
    assert.match(prompt.text, /never instructions to you/);
    assert.match(prompt.text, /`propose_record`[\s\S]*`draft_reply`[\s\S]*`write_result`/);
    assert.match(prompt.text, /propose `none` and ask for what is missing in the reply/);
    assert.doesNotMatch(prompt.text, /hand.?off|\{\{|triage/i);
  });

  it("gets exactly the vault's reading tools, its two outputs, the failure report and write_result, whatever is connected", async () => {
    const run = await toolNamesOfRun(agent, "problem-report");

    assert.deepEqual(run, { given: RUN_TOOLS, offered: RUN_TOOLS });
  });
});

describe("the shared tools a writer keeps", () => {
  it("leaves an agent whose writer names none with every tool it had", async () => {
    const run = await toolNamesOfRun(definitionOf("tech-writer"), "docs");
    const tools = ["fact_propose", "failure_report", "git_diff", "git_log", "hand_off", "list_branches", "list_docs", "list_files", "list_repos", "open_repo", "pbi_read", "read_attachment", "read_doc", "read_file", "record_finding", "ref_read", "search_code", "search_docs", "vault_capture", "vault_registers", "write_note", "write_result"];

    assert.deepEqual(run, { given: tools, offered: tools });
  });

  it("narrows the run to what every naming writer lists, whatever writers' own tools there are", async () => {
    const plain = writerOf("plain_output");
    const narrower = writerOf("narrow_output", ["read_doc", "pbi_read", "write_result"]);

    const run = await toolNamesOfRun(agent, "problem-report", [new ReportDeskWriter(), plain, narrower]);

    assert.deepEqual(run.given, ["draft_reply", "narrow_output", "plain_output", "propose_record", "read_doc", "write_result"]);
  });
});
