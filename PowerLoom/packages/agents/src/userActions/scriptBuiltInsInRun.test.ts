import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import type { ActionHost, Outcome } from "@powerloom/actions";
import { findAction, reportFailureAction, runAction, type ActionContext, type NewFailureReport } from "@powerloom/core";
import { actionAgentRunOf } from "../actionAgentRunOf";
import { actionToolOf } from "../actionTool";
import type { AgentRunSession } from "../AgentRunSession";
import { ReadLog } from "../evidence/ReadLog";
import type { TaskContext } from "../models/TaskContext";
import { RUN_TASK } from "../testing/runToolOf";
import { depsOf } from "../toolset/catalog/standIns";
import { grantedActionTools } from "./grantedActionTools";
import { runUserActionContext } from "./runUserActionContext";
import { actionOf, agentOf, granting, storing } from "./testing/grantedUserAction";

const CALLS_BUILT_INS = { effect: "write" as const, writes: ["failure.report"], reads: ["codeRules.read", "vault.registers"] };
const FAILURE = { vault: "work", kind: "tool_error", tool: "ref_read", saw: "500", workaround: "continued_without", impact: "weaker_evidence" };
const RULE = ["## Security", "### GR-001 Never log a token", "> **Active** · lesson · Created: 2026-11-14", "- Applies to: all"].join("\n");
const ISSUES = [
  "## KI-001 Export drops the header",
  "> **Open** · Created 2026-10-01 · Updated 2026-10-01",
  "",
  "## [RESOLVED] KI-002 Login loops",
  "> **Fixed** · Created 2026-09-01 · Updated 2026-09-02",
].join("\n");

// The run's vault "work" with a global code rule and a project's known issues.
async function vault(test: TestContext): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "script-built-ins-"));
  const prior = process.env.VAULTS_DIR;

  await mkdir(join(root, "work", "code-rules"), { recursive: true });
  await mkdir(join(root, "work", "shop"), { recursive: true });
  await writeFile(join(root, "work", "code-rules", "global.md"), RULE);
  await writeFile(join(root, "work", "shop", "shop-known-issues.md"), ISSUES);
  process.env.VAULTS_DIR = root;
  test.after(async () => {
    if (prior === undefined) delete process.env.VAULTS_DIR;
    else process.env.VAULTS_DIR = prior;

    await rm(root, { recursive: true, force: true });
  });
}

// A database with the active vault, no failure reported today, which keeps the reports written.
function database(reports: NewFailureReport[]) {
  const rows = () => Object.assign(Promise.resolve([{ name: "work", removedAt: null }]), { limit: async () => [] });

  return {
    select: () => ({ from: () => ({ where: rows }) }),
    insert: () => ({ values: (report: NewFailureReport) => ({ returning: async () => (reports.push(report), [{ id: reports.length }]) }) }),
  };
}

// A run with a granted user action whose script asks for these built-ins; what each answered, in order.
async function runScript(calls: [string, unknown][]) {
  const reports: NewFailureReport[] = [];
  const outcomes: Outcome<unknown>[] = [];
  const script = async (host: ActionHost): Promise<Outcome<unknown>> => {
    for (const [name, input] of calls) {
      outcomes.push(await host.invoke(name, input, { actor: "", vault: "work", runId: "42" }, new AbortController().signal));
    }

    return { ok: true, value: "done" };
  };
  const action = actionOf("work", CALLS_BUILT_INS, [], script);
  const agent = granting(agentOf("better-research"), "work", action);
  const deps = depsOf({ db: database(reports), ...storing(() => agent) });
  const run = actionAgentRunOf({ deps, agent } as TaskContext, { runId: 42, commitRootRunId: 42 } as AgentRunSession, RUN_TASK, new ReadLog(""), { repos: [{ name: "Repo" }] as never });
  const context = runUserActionContext(deps, run, {} as never);
  const [tool] = grantedActionTools(deps.config, agent, "work", [action], context, { log: { record: async () => {} } as never, access: run.access });

  await tool!.handler({ id: 7 });

  return { reports, outcomes, run, context, deps };
}

// The same call as a chat on the vault makes it: no run.
async function inChat(db: unknown, name: string, input: unknown): Promise<Outcome<unknown>> {
  return runAction(findAction(name)!, { db, actor: "claude-code", sessionVault: "work" } as ActionContext, input);
}

describe("a built-in a user action's script invokes in a run", () => {
  it("records failure.report as a chat's, with the target left to the tool, outside the run's reports", async (t) => {
    await vault(t);

    const { reports, outcomes, context } = await runScript([["failure.report", FAILURE]]);

    assert.deepEqual(outcomes, [{ ok: true, value: { text: "Recorded as FR-1." } }]);
    assert.deepEqual(reports.map((report) => [report.origin, report.agentId, report.actor, report.runId, report.taskId, report.target]), [["chat", "chat", "agent:better-research", null, null, "ref_read"]]);

    const own = await actionToolOf(reportFailureAction, context).handler({ ...FAILURE, target: "ref_read" });

    assert.match(own.text, /^Recorded as FR-2\./);
  });

  it("refuses in failure.report a tool that isn't PowerLoom's, as in a chat", async (t) => {
    await vault(t);

    const { reports, outcomes } = await runScript([["failure.report", { ...FAILURE, tool: "WebSearch" }]]);

    assert.match((outcomes[0] as { error: string }).error, /^WebSearch isn't a PowerLoom tool/);
    assert.deepEqual(reports, []);
  });

  it("reads codeRules.read as a chat does: the global rules when no repo is named, and no run text", async (t) => {
    await vault(t);

    const { outcomes, deps } = await runScript([["codeRules.read", { vault: "work" }]]);

    assert.deepEqual(outcomes[0], await inChat(deps.db, "codeRules.read", { vault: "work" }));
    assert.deepEqual(Object.keys((outcomes[0] as { value: object }).value), ["paths", "rules"]);
  });

  it("lists vault.registers as a chat does: every register's open records, and no run text", async (t) => {
    await vault(t);

    const { outcomes, deps } = await runScript([["vault.registers", { vault: "work" }]]);
    const value = (outcomes[0] as { value: { issues: { id: string }[] } }).value;

    assert.deepEqual(outcomes[0], await inChat(deps.db, "vault.registers", { vault: "work" }));
    assert.deepEqual([value.issues.map((issue) => issue.id), "text" in value], [["KI-001"], false]);
  });
});
