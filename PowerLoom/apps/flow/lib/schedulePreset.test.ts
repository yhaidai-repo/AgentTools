import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cronOf, defaultSchedule, formOf, isFiveFields, scheduleSummary, type ScheduleForm } from "./schedulePreset";

const form = (changes: Partial<ScheduleForm>): ScheduleForm => ({ repeat: "daily", time: "09:00", day: 1, hours: 6, cron: "", ...changes });

describe("a Schedule trigger's one line", () => {
  it("builds the cron of each preset from its time, day or step", () => {
    assert.equal(cronOf(form({ repeat: "daily", time: "09:00" })), "0 9 * * *");
    assert.equal(cronOf(form({ repeat: "daily", time: "07:30" })), "30 7 * * *");
    assert.equal(cronOf(form({ repeat: "weekdays", time: "18:05" })), "5 18 * * 1-5");
    assert.equal(cronOf(form({ repeat: "weekly", time: "09:00", day: 3 })), "0 9 * * 3");
    assert.equal(cronOf(form({ repeat: "hours", hours: 4, time: "00:00" })), "0 */4 * * *");
    assert.equal(cronOf(form({ repeat: "hours", hours: 6, time: "09:30" })), "30 9/6 * * *");
    assert.equal(cronOf(form({ repeat: "hours", hours: 3, time: "00:15" })), "15 */3 * * *");
    assert.equal(cronOf(form({ repeat: "custom", cron: "0 9 1 * *" })), "0 9 1 * *");
  });

  it("reads a preset's cron back into the same line, and any other cron as Custom", () => {
    assert.deepEqual(pick(formOf("0 9 * * *")), ["daily", "09:00"]);
    assert.deepEqual(pick(formOf("30 7 * * *")), ["daily", "07:30"]);
    assert.deepEqual(pick(formOf("5 18 * * 1-5")), ["weekdays", "18:05"]);
    assert.deepEqual(pick(formOf("0 9 * * 3")), ["weekly", "09:00", 3]);
    assert.deepEqual(pick(formOf("0 9 * * 7")), ["weekly", "09:00", 0]);
    assert.deepEqual(pick(formOf("0 */4 * * *")), ["hours", 4, "00:00"]);
    assert.deepEqual(pick(formOf("30 9/6 * * *")), ["hours", 6, "09:30"]);
    assert.deepEqual(pick(formOf("0 24/6 * * *")), ["custom", "0 24/6 * * *"]);
    assert.deepEqual(pick(formOf("0 9/5 * * *")), ["custom", "0 9/5 * * *"]);
    assert.deepEqual(pick(formOf("0 9 1 * *")), ["custom", "0 9 1 * *"]);
    assert.deepEqual(pick(formOf("0 */5 * * *")), ["custom", "0 */5 * * *"]);
    assert.deepEqual(pick(formOf("61 9 * * *")), ["custom", "61 9 * * *"]);
    assert.deepEqual(pick(formOf("0 24 * * *")), ["custom", "0 24 * * *"]);
  });

  it("gives back the cron it was built from for every preset", () => {
    for (const cron of ["0 9 * * *", "45 23 * * *", "0 6 * * 1-5", "15 8 * * 0", "0 */1 * * *", "0 */12 * * *", "30 9/6 * * *", "15 */3 * * *"]) {
      assert.equal(cronOf(formOf(cron)), cron);
    }
  });

  it("sums a schedule up in plain words", () => {
    assert.equal(scheduleSummary("0 9 * * *"), "Every day at 09:00");
    assert.equal(scheduleSummary("0 9 * * 1-5"), "Weekdays at 09:00");
    assert.equal(scheduleSummary("0 9 * * 1"), "Every Monday at 09:00");
    assert.equal(scheduleSummary("0 */1 * * *"), "Every hour");
    assert.equal(scheduleSummary("0 */6 * * *"), "Every 6 hours");
    assert.equal(scheduleSummary("30 9/6 * * *"), "Every 6 hours from 09:30");
    assert.equal(scheduleSummary("0 9/1 * * *"), "Every hour from 09:00");
    assert.equal(scheduleSummary("*/10 * * * *"), "Cron */10 * * * *");
  });

  it("starts a chosen Schedule every day at 09:00 in this browser's time zone, and counts five fields", () => {
    const schedule = defaultSchedule();

    assert.equal(schedule.cron, "0 9 * * *");
    assert.equal(schedule.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone);
    assert.equal(isFiveFields(" 0  9 * * 1-5 "), true);
    assert.equal(isFiveFields("0 9 * *"), false);
    assert.equal(isFiveFields(""), false);
  });
});

function pick(value: ScheduleForm): unknown[] {
  switch (value.repeat) {
    case "weekly":
      return [value.repeat, value.time, value.day];
    case "hours":
      return [value.repeat, value.hours, value.time];
    case "custom":
      return [value.repeat, value.cron];
    default:
      return [value.repeat, value.time];
  }
}
