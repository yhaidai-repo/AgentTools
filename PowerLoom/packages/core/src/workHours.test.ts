import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runAction } from "./actions/runAction";
import { saveWorkHoursSettingsAction } from "./actions/saveWorkHoursSettingsAction";
import type { ActionContext } from "./models/ActionContext";
import type { WorkHours } from "./models/WorkHours";
import { readWorkHours, readWorkHoursView } from "./workHours";

const HOURS: WorkHours = { timeZone: "Europe/Kyiv", days: [1, 2, 3, 4], start: "08:30", end: "16:45" };

// The config table holding at most one saved value.
function contextWith(saved?: unknown): ActionContext {
  const rows = saved === undefined ? [] : [{ key: "vault:work:workHours", value: saved }];
  const db = { select: () => ({ from: () => ({ where: async () => rows }) }) };

  return { db } as unknown as ActionContext;
}

describe("the work hours of a vault", () => {
  it("are Monday to Friday, nine to five UTC while the vault saved none", async () => {
    const hours = await readWorkHours(contextWith().db, "work", "UTC");

    assert.deepEqual(hours, { timeZone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" });
  });

  it("are the default hours in this PC's zone while the vault saved none, and say the zone is the PC's", async () => {
    const view = await readWorkHoursView(contextWith().db, "work", "Asia/Bangkok");

    assert.deepEqual(view, { hours: { timeZone: "Asia/Bangkok", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" }, zoneFromThisPc: true });
    assert.equal((await readWorkHours(contextWith().db, "work", "Asia/Bangkok")).timeZone, "Asia/Bangkok");
  });

  it("follow the PC's zone while the default hours are saved as they are, whatever the order of the days", async () => {
    const saved = { timeZone: "UTC", days: [5, 4, 3, 2, 1, 1], start: "09:00", end: "17:00" };
    const view = await readWorkHoursView(contextWith(saved).db, "work", "Asia/Bangkok");

    assert.equal(view.hours.timeZone, "Asia/Bangkok");
    assert.equal(view.zoneFromThisPc, true);
  });

  it("keep what the vault chose, UTC with other hours included", async () => {
    const utcOwnHours = { timeZone: "UTC", days: [1, 2, 3, 4, 5], start: "08:00", end: "17:00" };

    assert.deepEqual(await readWorkHoursView(contextWith(HOURS).db, "work", "Asia/Bangkok"), { hours: HOURS, zoneFromThisPc: false });
    assert.deepEqual(await readWorkHoursView(contextWith(utcOwnHours).db, "work", "Asia/Bangkok"), { hours: utcOwnHours, zoneFromThisPc: false });
    assert.deepEqual(await readWorkHoursView(contextWith({ timeZone: "Europe/Kyiv" }).db, "work", "Asia/Bangkok"), { hours: { timeZone: "Europe/Kyiv", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" }, zoneFromThisPc: false });
  });

  it("keep UTC a user chose, even with the default values, and say the zone is not the PC's", async () => {
    const chosenUtc = { timeZone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00", chosen: true };
    const view = await readWorkHoursView(contextWith(chosenUtc).db, "work", "Asia/Bangkok");

    assert.deepEqual(view, { hours: { timeZone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" }, zoneFromThisPc: false });
  });

  it("still follow the PC's zone for default hours stored without the flag", async () => {
    const unflagged = { timeZone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" };
    const view = await readWorkHoursView(contextWith(unflagged).db, "work", "Asia/Bangkok");

    assert.deepEqual(view, { hours: { timeZone: "Asia/Bangkok", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" }, zoneFromThisPc: true });
  });

  it("are read as PowerLoom saved them", async () => {
    const hours = await readWorkHours(contextWith(HOURS).db, "work");

    assert.deepEqual(hours, HOURS);
  });

  it("are saved by PowerLoom for the vault asked", async () => {
    const saved: unknown[] = [];
    const powerloom = { saveWorkHours: async (vault: string, hours: WorkHours) => (saved.push({ vault, hours }), { ok: true, value: hours }) };
    const context = { powerloom } as unknown as ActionContext;

    const result = await runAction(saveWorkHoursSettingsAction, context, { vault: "work", ...HOURS });

    assert.deepEqual(result, { ok: true, value: HOURS });
    assert.deepEqual(saved, [{ vault: "work", hours: HOURS }]);
  });

  it("are refused before calling PowerLoom without a day, with a day outside the week or with a time not written HH:mm", async () => {
    const context = { powerloom: { saveWorkHours: async () => { throw new Error("must not be called"); } } } as unknown as ActionContext;

    for (const wrong of [{ days: [] }, { days: [0] }, { days: [8] }, { start: "9:00" }, { end: "24:00" }, { timeZone: " " }]) {
      const result = await runAction(saveWorkHoursSettingsAction, context, { vault: "work", ...HOURS, ...wrong });

      assert.equal(result.ok, false, JSON.stringify(wrong));
    }
  });
});
