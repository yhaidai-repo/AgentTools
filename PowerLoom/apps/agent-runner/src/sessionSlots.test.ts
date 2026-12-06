import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { RunnerMaintenance } from "./RunnerMaintenance";
import { RunnerServer } from "./runnerServer";

const NOT_USED = (async () => { throw new Error("not used here"); }) as never;
const PORT = 32421;
const RUNNING_PORT = 32422;

function serverWithSlots(slots: number): RunnerServer {
  return new RunnerServer(NOT_USED, NOT_USED, NOT_USED, {} as never, "not used", null, null, async () => slots);
}

function serverWhoseTasksRunUntil(ended: Promise<void>, slots: number): RunnerServer {
  return new RunnerServer(() => ended, NOT_USED, NOT_USED, {} as never, "not used", null, null, async () => slots);
}

async function startTask(port: number): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`http://127.0.0.1:${port}/runs`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ taskId: "AT-1", agentId: "research", pbiId: null }) });

  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe("the runner's slots lent to agent sessions", () => {
  const listening = serverWithSlots(1);

  after(async () => {
    await listening.close();
  });

  it("lend a free slot, and none once every parallel run is taken", async () => {
    const server = serverWithSlots(2);
    const first = await server.takeSessionSlot();
    const second = await server.takeSessionSlot();
    const third = await server.takeSessionSlot();

    assert.ok(first);
    assert.ok(second);
    assert.equal(third, null);
    assert.equal(server.runsInProgress(), 2);
  });

  it("free the slot when the agent session ends, once however often it is released", async () => {
    const server = serverWithSlots(1);
    const slot = await server.takeSessionSlot();

    assert.equal(await server.takeSessionSlot(), null);
    slot?.release();
    slot?.release();

    const again = await server.takeSessionSlot();

    assert.ok(again);
    assert.equal(await server.takeSessionSlot(), null);
  });

  it("read the parallel runs setting at every call, so a change counts at once", async () => {
    let limit = 1;
    const server = new RunnerServer(NOT_USED, NOT_USED, NOT_USED, {} as never, "not used", null, null, async () => limit);

    assert.ok(await server.takeSessionSlot());
    assert.equal(await server.takeSessionSlot(), null);

    limit = 3;

    assert.ok(await server.takeSessionSlot());
  });

  it("keep a task from starting while agent sessions hold every slot", async () => {
    listening.listen(PORT);
    await listening.takeSessionSlot();

    const answer = await startTask(PORT);

    assert.equal(answer.status, 409);
    assert.match(String(answer.body.error), /1 agent session/);
    assert.equal(answer.body.sessionRuns, 1);
  });
});

describe("the runner's slot status, read without taking a slot", () => {
  let endTasks = () => {};
  const tasksEnded = new Promise<void>((resolve) => { endTasks = resolve; });
  const running = serverWhoseTasksRunUntil(tasksEnded, 3);

  before(() => running.listen(RUNNING_PORT));

  after(async () => {
    endTasks();
    await running.close();
  });

  it("tell the limit, the agent sessions and the free slots however often it is read, and take or free none of them", async () => {
    const server = serverWithSlots(3);

    await server.takeSessionSlot();

    const first = await server.sessionSlotStatus();
    const again = await server.sessionSlotStatus();

    assert.deepEqual(first, { maxParallelRuns: 3, runningTasks: 0, sessionRuns: 1, freeSlots: 2, maintenance: false });
    assert.deepEqual(again, first);
    assert.ok(await server.takeSessionSlot());
    assert.ok(await server.takeSessionSlot());
    assert.equal(await server.takeSessionSlot(), null);
  });

  it("count a running task like an agent session, and leave no slot free once together they take every one", async () => {
    const started = await startTask(RUNNING_PORT);

    await running.takeSessionSlot();

    const shared = await running.sessionSlotStatus();
    const last = await running.takeSessionSlot();
    const full = await running.sessionSlotStatus();

    assert.equal(started.status, 202);
    assert.deepEqual(shared, { maxParallelRuns: 3, runningTasks: 1, sessionRuns: 1, freeSlots: 1, maintenance: false });
    assert.ok(last);
    assert.deepEqual([full.runningTasks, full.sessionRuns, full.freeSlots], [1, 2, 0]);
    assert.equal(await running.takeSessionSlot(), null);
  });

  it("shows a released session slot exactly once across repeated status reads", async () => {
    const server = serverWithSlots(2);
    const slot = await server.takeSessionSlot();

    assert.deepEqual(await server.sessionSlotStatus(), await server.sessionSlotStatus());
    assert.equal((await server.sessionSlotStatus()).freeSlots, 1);

    slot?.release();
    slot?.release();

    const released = await server.sessionSlotStatus();

    assert.deepEqual(released, { maxParallelRuns: 2, runningTasks: 0, sessionRuns: 0, freeSlots: 2, maintenance: false });
    assert.deepEqual(await server.sessionSlotStatus(), released);
  });

  it("follow the parallel runs setting at every read: a raised limit frees a slot, one lowered below what runs frees none", async () => {
    let limit = 2;
    const server = new RunnerServer(NOT_USED, NOT_USED, NOT_USED, {} as never, "not used", null, null, async () => limit);

    await server.takeSessionSlot();
    await server.takeSessionSlot();

    const full = await server.sessionSlotStatus();
    const refusedWhenFull = await server.takeSessionSlot();

    limit = 3;

    const raised = await server.sessionSlotStatus();
    const lentWhenRaised = await server.takeSessionSlot();

    limit = 1;

    const overfull = await server.sessionSlotStatus();
    const refusedWhenOverfull = await server.takeSessionSlot();

    assert.deepEqual([full.maxParallelRuns, full.freeSlots, refusedWhenFull], [2, 0, null]);
    assert.deepEqual([raised.maxParallelRuns, raised.freeSlots], [3, 1]);
    assert.ok(lentWhenRaised);
    assert.deepEqual([overfull.maxParallelRuns, overfull.sessionRuns, overfull.freeSlots, refusedWhenOverfull], [1, 3, 0, null]);
  });

  it("leave no slot free during deployment maintenance, without naming its owner, and free them again once it ends", async (t) => {
    const folder = await mkdtemp(join(tmpdir(), "runner-slot-status-"));

    t.after(() => rm(folder, { recursive: true, force: true }));

    const maintenance = new RunnerMaintenance(join(folder, "maintenance.json"));
    const server = new RunnerServer(NOT_USED, NOT_USED, NOT_USED, {} as never, "not used", null, maintenance, async () => 2);
    const owner = randomUUID();

    maintenance.acquire(owner);

    const during = await server.sessionSlotStatus();
    const refusedDuring = await server.takeSessionSlot();

    maintenance.release(owner);

    const ended = await server.sessionSlotStatus();

    assert.deepEqual(during, { maxParallelRuns: 2, runningTasks: 0, sessionRuns: 0, freeSlots: 0, maintenance: true });
    assert.equal(refusedDuring, null);
    assert.deepEqual([ended.freeSlots, ended.maintenance], [2, false]);
    assert.ok(await server.takeSessionSlot());
  });
});
