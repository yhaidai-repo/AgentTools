import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { JsonlUsageStore, type StoredTraceEvent } from "@agenttools/usage";
import { TRACE_TAIL_EVENTS, loadRunTraceTail, loadRunTurnLimits } from "./runTraceTail";
import { runTurnLimitsOf } from "./runTurnLimits";

const START = new Date("2026-12-01T10:00:00Z").getTime();

function textEvent(runId: string, seq: number): StoredTraceEvent {
  return { runId, seq, at: new Date(START + seq * 1000), type: "text", payload: { text: `line ${seq}` } };
}

function agentPhase(runId: string): StoredTraceEvent {
  return { runId, seq: 1, at: new Date(START), type: "phase", payload: { name: "agent", turnsLimit: 40, subAgentTurnsLimit: 20 } };
}

function subAgentTurn(runId: string, seq: number, subAgentId: string, turns: number): StoredTraceEvent {
  return { runId, seq, at: new Date(START + seq * 1000), type: "sub_agent_turn", payload: { subAgentId, turns, maxTurns: 20 } };
}

async function storeWith(events: StoredTraceEvent[]): Promise<{ store: JsonlUsageStore; folder: string }> {
  const folder = await mkdtemp(join(tmpdir(), "run-trace-tail-"));
  const store = new JsonlUsageStore(folder);

  await store.appendTrace(events);

  return { store, folder };
}

describe("loadRunTraceTail", () => {
  it("reads the whole trace of a run that has no more than the cap", async (t) => {
    const { store, folder } = await storeWith([agentPhase("7"), ...Array.from({ length: TRACE_TAIL_EVENTS - 1 }, (_, index) => textEvent("7", index + 2)), textEvent("8", 2)]);
    t.after(() => rm(folder, { recursive: true, force: true }));

    const { events, total } = await loadRunTraceTail(store, 7);

    assert.deepEqual([events.length, total, events[0].seq], [TRACE_TAIL_EVENTS, TRACE_TAIL_EVENTS, 1]);
    assert.ok(events.every((event) => event.runId === "7"));
  });

  it("reads the last events of a longer run and the size of the whole trace", async (t) => {
    const { store, folder } = await storeWith([agentPhase("7"), ...Array.from({ length: TRACE_TAIL_EVENTS + 99 }, (_, index) => textEvent("7", index + 2))]);
    t.after(() => rm(folder, { recursive: true, force: true }));

    const { events, total } = await loadRunTraceTail(store, 7);

    assert.deepEqual([events.length, total, events[0].seq, events[events.length - 1].seq], [TRACE_TAIL_EVENTS, TRACE_TAIL_EVENTS + 100, 101, TRACE_TAIL_EVENTS + 100]);
  });

  it("is empty for a run without a trace", async (t) => {
    const { store, folder } = await storeWith([]);
    t.after(() => rm(folder, { recursive: true, force: true }));

    assert.deepEqual(await loadRunTraceTail(store, 7), { events: [], total: 0 });
  });
});

describe("loadRunTurnLimits", () => {
  it("counts the sub-agents of the whole run, also those the shown tail no longer holds, as the trace derivation does", async (t) => {
    const trace = [
      agentPhase("7"),
      subAgentTurn("7", 2, "a", 1),
      subAgentTurn("7", 3, "b", 1),
      subAgentTurn("7", 4, "a", 2),
      ...Array.from({ length: TRACE_TAIL_EVENTS + 50 }, (_, index) => textEvent("7", index + 5)),
      subAgentTurn("7", TRACE_TAIL_EVENTS + 60, "c", 4),
      subAgentTurn("8", 2, "z", 99),
    ];
    const { store, folder } = await storeWith(trace);
    t.after(() => rm(folder, { recursive: true, force: true }));

    const limits = await loadRunTurnLimits(store, 7);
    const tail = (await loadRunTraceTail(store, 7)).events;

    assert.deepEqual(limits, { maxTurns: 40, subAgentMaxTurns: 20, subAgentTurns: 2 + 1 + 4, subAgents: 3 });
    assert.deepEqual(limits, runTurnLimitsOf(trace.filter((event) => event.runId === "7")));
    assert.equal(runTurnLimitsOf(tail).subAgents, 1);
  });

  it("knows no limit of a run without an agent phase, and no sub-agent of one without them", async (t) => {
    const { store, folder } = await storeWith([textEvent("7", 1)]);
    t.after(() => rm(folder, { recursive: true, force: true }));

    assert.deepEqual(await loadRunTurnLimits(store, 7), { maxTurns: null, subAgentMaxTurns: null, subAgentTurns: 0, subAgents: 0 });
  });
});
