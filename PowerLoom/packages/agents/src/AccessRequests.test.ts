import assert from "node:assert/strict";
import { afterEach, it, mock } from "node:test";
import { AccessRequests } from "./AccessRequests";
import type { OutsideAccessContext } from "./models/OutsideAccessContext";
import { fakeTaskStatusApi } from "./tasks/fakeTaskStatusApi";

const context: OutsideAccessContext = { vault: "demo", taskId: "AT-demo", pbiId: null, runId: 1, agentId: "synthetic", owner: "powerloom-run-1" };
const resource = { kind: "sql" as const, resource: "db", target: "synthetic" };

afterEach(() => mock.restoreAll());

// One human task per resource while it is open, and the anchor on the agent task, are PowerLoom's (its tests read them back,
// the repeated and concurrent calls included): the runner sends the task it wants and returns what PowerLoom answers.
it("sends the human task with its fix and the agent task to anchor, and returns the task PowerLoom made or reused", async () => {
  const api = fakeTaskStatusApi({ access: { id: "HT-alpha", created: false } });

  mock.method(globalThis, "fetch", api.fetcher);

  const result = await new AccessRequests("http://powerloom.test").request(context, resource, "read_sql", "synthetic refusal");
  const [call] = api.calls;
  const data = call.body.data as { why: string; accessRequest: object };

  assert.deepEqual(result, { id: "HT-alpha", created: false });
  assert.equal(api.calls.length, 1);
  assert.deepEqual([call.action, call.body.vault, call.body.pbiId, call.body.agentTaskId, call.body.runId, call.body.kind, call.body.resource], ["access-requests", "demo", null, "AT-demo", 1, "sql", "db"]);
  assert.equal(call.body.title, "Access to db for synthetic");
  assert.match(String(call.body.body), /Read SQL/);
  assert.match(data.why, /synthetic's read_sql on db was refused: synthetic refusal/);
  assert.deepEqual(data.accessRequest, { kind: "sql", resource: "db", agentTaskId: "AT-demo" });
});
