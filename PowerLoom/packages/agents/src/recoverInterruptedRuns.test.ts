import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { recoverInterruptedRuns, recoverInterruptedRunsWithRetry } from "./recoverInterruptedRuns";
import { fakeTaskStatusApi } from "./tasks/fakeTaskStatusApi";

// A run left `running` by a crash or restart would keep an execution "running" for ever (KI-013): the runner has PowerLoom close
// it at start (the status change and the history are PowerLoom's: its tests read them back).
describe("recoverInterruptedRuns", () => {
  afterEach(() => mock.restoreAll());

  it("asks PowerLoom to recover the runs left running, except the tasks running now, and returns the tasks put back", async () => {
    const api = fakeTaskStatusApi({ recovered: ["RT-1-001"] });

    mock.method(globalThis, "fetch", api.fetcher);

    const released = await recoverInterruptedRuns("http://powerloom.test", new Set(["AT-1-002", "AT-1-002"]));

    assert.deepEqual(released, ["RT-1-001"]);
    assert.deepEqual(api.calls, [{ action: "recover-interrupted", taskId: null, body: { liveTaskIds: ["AT-1-002"] } }]);
  });

  it("recovers every run at a cold start", async () => {
    const api = fakeTaskStatusApi();

    mock.method(globalThis, "fetch", api.fetcher);

    assert.deepEqual(await recoverInterruptedRuns("http://powerloom.test"), []);
    assert.deepEqual(api.calls.map((call) => call.body), [{ liveTaskIds: [] }]);
  });

  it("is retried with a growing pause while PowerLoom does not answer, and gives up after five attempts without throwing", async () => {
    const pauses: number[] = [];
    let calls = 0;

    mock.method(globalThis, "fetch", async () => {
      calls++;

      throw new TypeError("fetch failed");
    });
    mock.method(console, "error", () => undefined);

    assert.deepEqual(await recoverInterruptedRunsWithRetry("http://powerloom.test", [], async (ms) => { pauses.push(ms); }), []);
    assert.equal(calls, 5);
    assert.deepEqual(pauses, [1000, 2000, 4000, 8000]);
  });

  it("returns what the first answer recovered once PowerLoom is up", async () => {
    const api = fakeTaskStatusApi({ recovered: ["RT-1-001"] });
    let refused = 1;

    mock.method(globalThis, "fetch", async (input: Request) => {
      if (refused-- > 0) {
        throw new TypeError("fetch failed");
      }

      return api.fetcher(input);
    });
    mock.method(console, "error", () => undefined);

    assert.deepEqual(await recoverInterruptedRunsWithRetry("http://powerloom.test", [], async () => undefined), ["RT-1-001"]);
  });
});
