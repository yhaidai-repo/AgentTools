import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cronOf, customCronNote, defaultSchedule, formOf, isFiveFields, scheduleProblem, scheduleSummary, zonedScheduleSummary, zoneSuffix, type ScheduleForm } from "./schedulePreset";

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
  });

  it("puts a custom cron in words where it can, else says Custom schedule and keeps the cron for a smaller line", () => {
    assert.equal(scheduleSummary("*/30 * * * *"), "Every 30 minutes");
    assert.equal(scheduleSummary("*/5 * * * *"), "Not valid: runs must be at least 15 minutes apart");
    assert.equal(scheduleSummary("0,5 * * * *"), "Not valid: runs must be at least 15 minutes apart");
    assert.equal(scheduleSummary("20 * * * *"), "Every hour at :20");
    assert.equal(scheduleSummary("0 9 1 * *"), "Day 1 of each month at 09:00");
    assert.equal(scheduleSummary("30 7 * * 1,4"), "Mon, Thu at 07:30");
    assert.equal(scheduleSummary("30 7 * * 0,7"), "Sun at 07:30");
    assert.equal(scheduleSummary("* * * * *"), "Not valid: runs must be at least 15 minutes apart");
    assert.equal(scheduleSummary("0 9 * 6 1-3"), "Custom schedule");
    assert.equal(scheduleSummary("0 25 1 * *"), "Custom schedule");
    assert.equal(customCronNote("* * * * *"), "* * * * *");
    assert.equal(customCronNote("0 9 1 * *"), null);
    assert.equal(customCronNote("0 9 * * *"), null);
  });

  it("says as it is typed what the server would refuse: not five fields, or runs closer than 15 minutes", () => {
    const tooOften = "Runs must be at least 15 minutes apart: every run is a paid one.";

    assert.equal(scheduleProblem("* * * * *"), tooOften);
    assert.equal(scheduleProblem("*/10 * * * *"), tooOften);
    assert.equal(scheduleProblem("0,5 9 * * *"), tooOften);
    assert.equal(scheduleProblem("0 9 * *"), "Five fields: minute hour day month weekday.");
    assert.equal(scheduleProblem("*/15 * * * *"), null);
    assert.equal(scheduleProblem("0 9 * * 1-5"), null);
    assert.equal(scheduleProblem("0 */6 * * *"), null);
    assert.equal(scheduleProblem("30 9/6 * * *"), null);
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

describe("zoneSuffix", () => {
  it("labels a schedule's times with the viewer's own clock or the zone they are read in", () => {
    assert.equal(zoneSuffix("Europe/Kyiv", "Asia/Tokyo"), " (Europe/Kyiv)");
    assert.equal(zoneSuffix("Europe/Kyiv", "Europe/Kyiv"), " (your time)");
    assert.equal(zoneSuffix("Europe/Kyiv", null), "");
  });
});

describe("zonedScheduleSummary", () => {
  it("labels a time of day, and a step that starts from one, in the zone's words", () => {
    assert.equal(zonedScheduleSummary("0 9 * * *", "Asia/Bangkok", "Asia/Bangkok"), "Every day at 09:00 (your time)");
    assert.equal(zonedScheduleSummary("0 6 * * *", "UTC", "Asia/Bangkok"), "Every day at 06:00 (UTC)");
    assert.equal(zonedScheduleSummary("0 9/4 * * *", "UTC", "Asia/Bangkok"), "Every 4 hours from 09:00 (UTC)");
    assert.equal(zonedScheduleSummary("0 */4 * * *", "UTC", "Asia/Bangkok"), "Every 4 hours (UTC)");
  });

  it("leaves a schedule that reads the same in every zone as it is", () => {
    assert.equal(zonedScheduleSummary("*/20 * * * *", "UTC", "Asia/Bangkok"), "Every 20 minutes");
    assert.equal(zonedScheduleSummary("0 6 1 * *", "UTC", "Asia/Bangkok"), "Day 1 of each month at 06:00 (UTC)");
    assert.equal(zonedScheduleSummary("0 9 * * *", "UTC", null), "Every day at 09:00");
  });
});
