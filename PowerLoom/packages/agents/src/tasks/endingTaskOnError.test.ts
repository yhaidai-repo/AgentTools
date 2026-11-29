import assert from "node:assert/strict";
import { afterEach, it, mock } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { depsOf, fakeConfig } from "../limits/fakes";
import { endingTaskOnError } from "./endingTaskOnError";
import { fakeTaskStatusApi } from "./fakeTaskStatusApi";
import { runAgentTask } from "./runAgentTask";

const job = { taskId: "AT-1", agentId: "planning", pbiId: null };
const tlsError = "git fetch origin dev: TLS connect error";

afterEach(() => mock.restoreAll());

// The task as the two reads find it; the error log's write fails, which the ending ignores.
function dbWithTask(status: string): PowerLoomDb {
  const task = { id: job.taskId, status, pbiId: null, vault: "work", data: null };

  return { select: () => ({ from: () => ({ where: async () => [task] }) }) } as unknown as PowerLoomDb;
}

function failingDeps(status: string, config: unknown = fakeConfig().config) {
  const api = fakeTaskStatusApi();

  mock.method(console, "error", () => {});
  mock.method(globalThis, "fetch", api.fetcher);

  return { api, deps: depsOf({ db: dbWithTask(status), config: config as never, powerloomUrl: "http://powerloom.test" }) };
}

const throwTlsError = async () => {
  throw new Error(tlsError);
};

it("ends the task as a failed attempt with the error when a step before the run throws", async () => {
  const configured = { get: async () => ({ options: { maxFailures: 2 } }) };
  const { api, deps } = failingDeps("in-progress", configured);

  await assert.rejects(endingTaskOnError(deps, job, throwTlsError), { message: tlsError });

  assert.deepEqual(api.calls.map((call) => [call.taskId, call.body.outcome, call.body.reason, call.body.maxFailures]), [["AT-1", "failed", tlsError, 2]]);
});

it("leaves a task that is no longer in progress alone", async () => {
  const { api, deps } = failingDeps("open");

  await assert.rejects(endingTaskOnError(deps, job, throwTlsError), { message: tlsError });

  assert.deepEqual(api.calls, []);
});

it("ends the task when the run throws before its first turn", async () => {
  const unconfigured = { get: async () => null };
  const { api, deps } = failingDeps("in-progress", unconfigured);

  await assert.rejects(runAgentTask(deps, job), /is not configured/);

  assert.deepEqual(api.calls.map((call) => [call.body.outcome, call.body.reason, call.body.maxFailures]), [["failed", "agent \"planning\" is not configured", 1]]);
});
