import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import type { CloseItemRequest } from "../models/CloseItemRequest";
import type { CommandContext } from "../models/CommandContext";
import type { FlowDefinition } from "../models/FlowDefinition";
import type { ItemStatus } from "../models/ItemStatus";
import type { PowerLoomPort } from "../models/PowerLoomPort";
import { cancelFlowWorkerCommand } from "./cancelFlowWorkerCommand";
import { cancelWorkerTask } from "./cancelWorkerTask";
import { runCommand } from "./runCommand";

const definition: FlowDefinition = {
  kind: "orchestrated",
  nodes: [
    { id: "coordinate", type: "agent", agent: "coordinator", kind: "coordination", title: "Coordinate", position: { x: 0, y: 0 }, entry: true },
    { id: "build", type: "agent", agent: "builder", kind: "implement", title: "Build", position: { x: 1, y: 0 } },
  ],
  edges: [{ id: "e1", from: "coordinate", to: "build", kind: "optional", mode: "task" }],
};

const SNAPSHOT = [{ flowId: "FL-1", flowVersion: 1, definition }];

interface RunEnd {
  /** How many status reads still see the run going after the stop. */
  afterReads?: number;
  /** The status the run's end leaves the task in. */
  leaves?: ItemStatus;
  /** The task stop's refusal, when the runner has no run to stop. */
  stopRefusal?: string;
}

// One worker task as the database and PowerLoom treat it: a stopped run ends the task a few reads later, and only an open or
// blocked task can be closed (the backend's ItemClosing).
function workerTask(status: ItemStatus, end: RunEnd = {}) {
  const task = { status };
  const calls: string[] = [];
  let readsLeft: number | null = null;

  const statusRead = () => {
    if (readsLeft !== null && readsLeft-- <= 0) {
      task.status = end.leaves ?? "blocked";
      readsLeft = null;
    }

    return [{ status: task.status }];
  };
  const rowsOf = (fields: object) => {
    if ("flowId" in fields) {
      return SNAPSHOT;
    }

    return "pbiId" in fields ? [{ taskId: "XT-1", pbiId: 12, status: task.status }] : statusRead();
  };
  const db = { select: (fields: object) => ({ from: () => ({ where: async () => rowsOf(fields) }) }) } as unknown as PowerLoomDb;
  const powerloom = {
    stopTask: async (itemId: string) => {
      calls.push(`stop ${itemId}`);

      if (end.stopRefusal) {
        task.status = end.leaves ?? task.status;

        return { ok: false, error: end.stopRefusal };
      }

      readsLeft = end.afterReads ?? 0;

      return { ok: true, value: itemId };
    },
    closeItem: async ({ itemId, adoId, decision }: CloseItemRequest) => {
      calls.push(`${decision} ${itemId} of ${adoId} while ${task.status}`);

      if (task.status !== "open" && task.status !== "blocked") {
        return { ok: false, error: `${itemId} is ${task.status}; only an open or blocked agent task can be cancelled.` };
      }

      task.status = "cancelled";

      return { ok: true, value: { status: "cancelled" } };
    },
  } as unknown as PowerLoomPort;
  const context = { actor: "human", db, powerloom } as CommandContext;

  return { task, calls, context };
}

function cancel(context: CommandContext) {
  return runCommand(cancelFlowWorkerCommand, context, { executionId: "FX-1", worker: { kind: "task", taskId: "XT-1" } });
}

describe("Cancel on a worker's task", () => {
  it("stops the run, waits until it has ended the task, and only then closes the task as cancelled", async () => {
    const world = workerTask("in-progress", { afterReads: 1 });

    const outcome = await cancel(world.context);

    assert.deepEqual(outcome, { ok: true, value: { kind: "task", taskId: "XT-1" } });
    assert.deepEqual(world.calls, ["stop XT-1", "cancel XT-1 of 12 while blocked"]);
    assert.equal(world.task.status, "cancelled");
  });

  it("closes an open or a blocked task without a stop", async () => {
    for (const status of ["open", "blocked"] as const) {
      const world = workerTask(status);

      assert.equal((await cancel(world.context)).ok, true);
      assert.deepEqual(world.calls, [`cancel XT-1 of 12 while ${status}`]);
      assert.equal(world.task.status, "cancelled");
    }
  });

  it("closes a task its run's own end reopened before the stop could take effect", async () => {
    const world = workerTask("in-progress", { leaves: "open" });

    assert.equal((await cancel(world.context)).ok, true);
    assert.deepEqual(world.calls, ["stop XT-1", "cancel XT-1 of 12 while open"]);
  });

  it("closes the task when the stop is refused because the run just ended", async () => {
    const world = workerTask("in-progress", { stopRefusal: "XT-1 isn't running now", leaves: "blocked" });

    assert.equal((await cancel(world.context)).ok, true);
    assert.equal(world.task.status, "cancelled");
  });

  it("says why a run that could not be stopped keeps its task, and closes nothing", async () => {
    const world = workerTask("in-progress", { stopRefusal: "The agent-runner didn't answer" });

    assert.deepEqual(await cancel(world.context), { ok: false, error: "The agent-runner didn't answer" });
    assert.deepEqual(world.calls, ["stop XT-1"]);
  });

  it("leaves a run that finished first as it ended, with PowerLoom's reason", async () => {
    const world = workerTask("in-progress", { leaves: "done" });

    const outcome = await cancel(world.context);

    assert.equal(outcome.ok, false);
    assert.match(outcome.ok ? "" : outcome.error, /is done; only an open or blocked/);
    assert.equal(world.task.status, "done");
  });

  it("gives up after its reads on a run that is still stopping, closing nothing", async () => {
    const world = workerTask("in-progress", { afterReads: 100 });

    const outcome = await cancelWorkerTask(world.context, { taskId: "XT-1", pbiId: 12, status: "in-progress" }, { reads: 3, intervalMs: 0 });

    assert.equal(outcome.ok, false);
    assert.match(outcome.ok ? "" : outcome.error, /still stopping.*Cancel again/);
    assert.deepEqual(world.calls, ["stop XT-1"]);
  });
});
