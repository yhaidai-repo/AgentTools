import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { wrapSessionMessage } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import type { AgentRunSession } from "../AgentRunSession";
import { DuplicateGuard } from "../DuplicateGuard";
import { keepWhatTheStopLeft } from "../generic/runGenericTask";
import type { GenericRun } from "../generic/models/GenericRun";
import type { TaskContext } from "../models/TaskContext";
import { noRepos } from "../repos/openRepos";
import { RunResult } from "../result/RunResult";
import { AgentToolset } from "../toolset/AgentToolset";
import { dbAnswering } from "../toolset/catalog/standIns";

type ItemRow = typeof localItem.$inferSelect;

const AGENT = {
  id: "reviewer",
  label: "Reviewer",
  enabled: true,
  model: { provider: "anthropic", model: "claude-sonnet-5-5" },
  limits: { maxTurns: 60, timeoutMinutes: 20 },
  budgets: { perRunUsd: 2, dailyUsd: 10 },
  capabilities: { webAccess: false, integrations: {} },
  options: {},
  optionSpecs: [],
  canAssign: [],
} as unknown as AgentDefinition;

// What the worker is told about its use after a tool call, through the real toolset.
async function noteAfterWriteResult(runLimits?: { maxTurns: number; budgetUsd: number }): Promise<string> {
  const context = { agent: AGENT, deps: { docsRoot: "docs", vaultRoot: "docs", db: dbAnswering([]), captureRules: null }, skills: { skills: [] } } as unknown as TaskContext;
  const task = { id: "agent-session-of-run-7", kind: "agent-session", vault: "work", pbiId: null, data: null } as unknown as ItemRow;
  const session = { runId: 1, spentUsd: 0.1 } as unknown as AgentRunSession;
  const toolset = await AgentToolset.open(context, session, task, { repos: noRepos(), guard: DuplicateGuard.none(), depth: 1, writers: [], isAgentSession: runLimits !== undefined, runLimits });
  const write = toolset.tools("first message").find((tool) => tool.name === "write_result")!;

  return (await write.handler({ status: "partial", body: "Still checking", evidence: [] })).text;
}

describe("the worker's view of its limits", () => {
  it("is the agent session's own turns and budget, not its agent's", async () => {
    const note = await noteAfterWriteResult({ maxTurns: 12, budgetUsd: 0.5 });

    assert.match(note, /turns: about 0 of 12/);
    assert.match(note, /budget: \$0\.10 of \$0\.50 used, 20%/);
  });

  it("is its agent's own for a task run", async () => {
    const note = await noteAfterWriteResult();

    assert.match(note, /turns: about 0 of 60/);
    assert.match(note, /budget: \$0\.10 of \$2\.00 used, 5%/);
  });
});

describe("a worker a limit or a Stop ended", () => {
  const stoppedRun = (lastWords: string, result = new RunResult()) => ({ toolset: { result, meter: { lastWords } } }) as unknown as GenericRun;

  it("still answers: what it had recorded stays, and one that recorded nothing answers with its last words as a partial result", () => {
    const empty = stoppedRun("The cut-off is probably 30 days");
    const recorded = new RunResult();

    recorded.record({ status: "partial", body: "Recorded early", data: null, evidence: [], waitingFor: [] });
    keepWhatTheStopLeft("max-turns", empty);
    keepWhatTheStopLeft("budget-exceeded", stoppedRun("ignored", recorded));

    assert.equal(empty.toolset!.result.latest?.status, "partial");
    assert.match(empty.toolset!.result.latest!.body, /Stopped by its turn limit before it wrote a result.*30 days/s);
    assert.equal(recorded.latest?.body, "Recorded early");
  });

  it("leaves a run that ended well alone", () => {
    const run = stoppedRun("done");

    keepWhatTheStopLeft("success", run);

    assert.equal(run.toolset!.result.latest, null);
  });
});

describe("the worker's first message", () => {
  it("asks it to record what it has early with write_result, then the final answer", () => {
    const message = wrapSessionMessage("coordinator", "Is the cut-off 30 days?");

    assert.match(message, /Record what you have early with write_result \(status partial\), then call it again with the final answer/);
    assert.match(message, /Is the cut-off 30 days\?/);
  });
});
