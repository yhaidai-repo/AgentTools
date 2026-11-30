import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ReadLog } from "../evidence/ReadLog";
import { ResearchResultWriter } from "../betterResearch/ResearchResultWriter";
import { DuplicateGuard } from "../DuplicateGuard";
import { AgentToolset } from "./AgentToolset";

const task = { id: "GT-11", pbiId: null, vault: "demo", data: {}, title: "Recheck" } as any;
const context = { deps: { db: {}, docsVaultName: "demo", powerloomUrl: "http://powerloom.test" }, agent: { id: "research", label: "Research", budgets: {}, capabilities: { integrations: {} } } } as any;

function toolsetWith(writer: ResearchResultWriter): AgentToolset {
  const input = { repos: { repos: [] }, writers: [writer], tasks: [] };

  return Reflect.construct(AgentToolset, [context, { runId: 1 }, task, input, null, DuplicateGuard.none(), { depth: 1 }]) as AgentToolset;
}

async function saveResearch(writer: ResearchResultWriter, status: string): Promise<void> {
  const save = writer.tools(new ReadLog("GT-11"))[0];

  await save.handler({ status, findings: [], options: [], not_found: [{ what: "a cause", looked: "the task" }], bug: null, start_points: [], relevant_docs: [], relevant_pages: [], question: "Recheck", conclusion: "ok", confidence: "high", next_reason: "Task complete." });
}

describe("the run's result at its end", () => {
  it("is missing when neither write_result nor the research result was written", () => {
    const toolset = toolsetWith(new ResearchResultWriter());

    assert.equal(toolset.hasResultAtEnd(), false);
    assert.equal(toolset.result.latest, null);
  });

  it("is the saved research result when the agent never called write_result", async () => {
    const writer = new ResearchResultWriter();
    const toolset = toolsetWith(writer);

    await saveResearch(writer, "complete");

    assert.equal(toolset.hasResultAtEnd(), true);
    assert.equal(toolset.result.latest?.status, "complete");
    assert.equal(toolset.result.latest?.body, "ok");
  });

  it("counts a research result of not_found as a complete answer", async () => {
    const writer = new ResearchResultWriter();
    const toolset = toolsetWith(writer);

    await saveResearch(writer, "not_found");

    assert.equal(toolset.hasResultAtEnd(), true);
    assert.equal(toolset.result.latest?.status, "complete");
  });

  it("keeps the agent's own write_result when it called it", async () => {
    const writer = new ResearchResultWriter();
    const toolset = toolsetWith(writer);

    await saveResearch(writer, "complete");
    toolset.result.record({ status: "partial", body: "So far", data: null, evidence: [], waitingFor: [] });

    assert.equal(toolset.hasResultAtEnd(), true);
    assert.equal(toolset.result.latest?.body, "So far");
  });
});
