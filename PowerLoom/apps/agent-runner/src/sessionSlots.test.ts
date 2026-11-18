import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { RunnerServer } from "./runnerServer";

const NOT_USED = (async () => { throw new Error("not used here"); }) as never;
const PORT = 32421;

function serverWithSlots(slots: number): RunnerServer {
  return new RunnerServer(NOT_USED, NOT_USED, NOT_USED, {} as never, "not used", null, null, async () => slots);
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
