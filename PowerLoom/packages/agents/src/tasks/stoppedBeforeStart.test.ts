import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { JsonlUsageStore } from "@agenttools/usage";
import { depsOf, fakeConfig } from "../limits/fakes";
import { fakeTaskStatusApi } from "./fakeTaskStatusApi";
import { runAgentTask } from "./runAgentTask";

const TASK = { id: "DT-1-001", status: "in-progress", vault: "v", pbiId: null, attempts: 0, data: {} };
const JOB = { taskId: TASK.id, agentId: "planning", pbiId: null, vault: "v" } as never;

function agentWith(dailyUsd: number): AgentDefinition {
  return { id: "planning", label: "Planning", enabled: true, prompt: "Plan.", promptVersion: 1, skills: [], capabilities: { integrations: {} }, model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" }, budgets: { dailyUsd, perRunUsd: 1 }, options: {} } as unknown as AgentDefinition;
}

// The reads runAgentTask makes, in order: the task, the vault's ADO settings, and the task's status again before a run starts.
function dbReading(statusBeforeRun: string) {
  const reads: unknown[][] = [[TASK], [], [{ status: statusBeforeRun }]];
  const chain = (): Record<string, unknown> => {
    const link: Record<string, unknown> = {
      from: () => link,
      where: () => link,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(reads.shift() ?? []).then(resolve),
    };

    return link;
  };

  return { select: chain };
}

// Bug 9000020: a task the runner checks before its run starts (a start the daily budget refuses) and that PowerLoom stops or cancels
// meanwhile ends blocked or is left alone; it is never handed back open for the dispatcher to claim again, and starts no run.
describe("a task stopped or cancelled before its run starts", () => {
  let folder = "";

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "stopped-before-start-"));
  });

  afterEach(async () => {
    mock.restoreAll();
    await rm(folder, { recursive: true, force: true });
  });

  function run(dailyUsd: number, stop: AbortSignal | undefined, statusBeforeRun = "in-progress") {
    const api = fakeTaskStatusApi();
    const global = fakeConfig().saved.global;
    const config = { get: async () => agentWith(dailyUsd), getGlobal: async () => global };
    const deps = depsOf({ db: dbReading(statusBeforeRun), config, skillFolders: async () => [], usageStore: new JsonlUsageStore(folder), powerloomUrl: "http://powerloom.test", stop });

    mock.method(globalThis, "fetch", api.fetcher);

    return { api, result: runAgentTask(deps, JOB) };
  }

  it("blocks a stopped task whose start the daily budget refused, instead of handing it back", async () => {
    const { api, result } = run(0, AbortSignal.abort());

    assert.equal(await result, null);
    assert.deepEqual(api.calls.map((call) => [call.body.outcome, call.body.reason]), [["blocked", "stopped before the runner started it"]]);
  });

  it("still hands back a task the daily budget refused when nothing stopped it", async () => {
    const { api, result } = run(0, undefined);

    assert.equal(await result, null);
    assert.deepEqual(api.calls.map((call) => call.body.outcome), ["released"]);
  });

  it("blocks a task stopped while its budget was reserved and starts no run", async () => {
    const { api, result } = run(5, AbortSignal.abort());

    assert.equal(await result, null);
    assert.deepEqual(api.calls.map((call) => [call.body.outcome, call.body.reason]), [["blocked", "stopped before the runner started it"]]);
  });

  it("starts no run for a task cancelled while the runner checked it, and ends nothing", async () => {
    const { api, result } = run(5, undefined, "cancelled");

    assert.equal(await result, null);
    assert.deepEqual(api.calls, []);
  });
});
