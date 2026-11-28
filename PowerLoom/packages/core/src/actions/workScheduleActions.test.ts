import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ActionContext } from "../models/ActionContext";
import type { WorkScheduleSaveRequest } from "../models/WorkScheduleSaveRequest";
import { forecastWorkScheduleAction } from "./forecastWorkScheduleAction";
import { readWorkScheduleAction } from "./readWorkScheduleAction";
import { runAction } from "./runAction";
import { saveWorkScheduleAction } from "./saveWorkScheduleAction";

const DATES = { pbiId: 7, taskId: null, implementationStart: "2026-12-01T09:00:00Z", result: "2026-12-02T09:00:00Z", boundImplementationStart: "2026-12-01T09:00:00Z", boundResult: "2026-12-03T09:00:00Z", late: true };
const SLOT = { pbiId: 7, taskId: null, stage: "implement", kind: "agent", startsAt: DATES.implementationStart, endsAt: DATES.result, boundStartsAt: DATES.boundImplementationStart, boundEndsAt: DATES.boundResult, locked: false };
const CHANGE = { pbiId: 7, taskId: null, saved: null, forecast: DATES };
const FORECAST = { slots: [SLOT], items: [DATES], diff: { addedSlots: [SLOT], removedSlots: [], changedItems: [CHANGE] }, lanes: 2, capacitySource: "saved", google: "used", saved: false };
const LOCK = { pbiId: 7, stage: "implement", kind: "user", startsAt: "2026-12-01T09:00:00Z", endsAt: "2026-12-01T10:00:00+02:00" };

// A chat's call: no run, and a port that notes what it is sent.
function chatContext() {
  const sent: { vault: string; request?: Partial<WorkScheduleSaveRequest> }[] = [];
  const answer = async (vault: string, request: Partial<WorkScheduleSaveRequest>) => {
    sent.push({ vault, request });

    return { ok: true, value: FORECAST };
  };
  const powerloom = {
    readWorkSchedule: async (vault: string) => {
      sent.push({ vault });

      return { ok: true, value: { savedAt: null, slots: [], items: [] } };
    },
    forecastWorkSchedule: answer,
    saveWorkSchedule: answer,
    proposeWorkSchedule: async () => assert.fail("a chat saves, it proposes nothing"),
  };
  const context = { db: { execute: async () => ({ rows: [] }) }, actor: "chat", powerloom } as unknown as ActionContext;

  return { context, sent };
}

describe("the work schedule actions", () => {
  it("read the named vault's saved schedule", async () => {
    const { context, sent } = chatContext();

    const outcome = await runAction(readWorkScheduleAction, context, { vault: "work" });

    assert.equal(outcome.ok, true);
    assert.deepEqual(sent, [{ vault: "work" }]);
  });

  it("answer a forecast with the dates and the number of changed slots, without the slots or an approval", async () => {
    const { context } = chatContext();

    const outcome = await runAction(forecastWorkScheduleAction, context, { vault: "work" });

    assert.deepEqual(outcome, { ok: true, value: { saved: false, slotsAdded: 1, slotsRemoved: 0, changedItems: [CHANGE], items: [DATES], lanes: 2, capacitySource: "saved", google: "used" } });
  });

  it("pass locks on, a task id left out as null", async () => {
    const { context, sent } = chatContext();

    await runAction(forecastWorkScheduleAction, context, { vault: "work", locks: [LOCK] });

    assert.deepEqual(sent[0].request?.locks, [{ ...LOCK, taskId: null }]);
  });

  it("refuse a lock without a time zone offset", async () => {
    const { context, sent } = chatContext();

    const outcome = await runAction(saveWorkScheduleAction, context, { vault: "work", locks: [{ ...LOCK, startsAt: "2026-12-01 09:00" }] });

    assert.equal(outcome.ok, false);
    assert.equal(sent.length, 0);
  });

  it("save as the caller, with no run", async () => {
    const { context, sent } = chatContext();

    await runAction(saveWorkScheduleAction, context, { vault: "work" });

    assert.deepEqual({ actor: sent[0].request?.actor, runId: sent[0].request?.runId }, { actor: "chat", runId: null });
  });

  it("need a vault outside a run", async () => {
    const { context } = chatContext();

    const outcome = await runAction(forecastWorkScheduleAction, context, {});

    assert.equal(outcome.ok, false);
  });
});
