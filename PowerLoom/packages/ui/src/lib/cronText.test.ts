import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { restoreZone } from "../testing/restoreZone";
import { cronText, localReading, zonedCronText } from "./cronText";

describe("cronText", () => {
  it("names the days of a weekly schedule", () => {
    assert.equal(cronText("0 6 * * 1,4"), "Mon, Thu at 06:00 UTC");
    assert.equal(cronText("15 6 * * 1"), "Mon at 06:15 UTC");
  });

  it("keeps the other forms", () => {
    assert.equal(cronText("0 */6 * * *"), "every 6 h");
    assert.equal(cronText("30 7 * * 1-5"), "weekdays at 07:30 UTC");
    assert.equal(cronText("0 6 1 * *"), "0 6 1 * * UTC");
  });

  it("words the first and the last time of a day", () => {
    assert.equal(cronText("0 0 * * *"), "daily at 00:00 UTC");
    assert.equal(cronText("59 23 * * *"), "daily at 23:59 UTC");
    assert.equal(cronText("05 07 * * 1-5"), "weekdays at 07:05 UTC");
  });

  it("keeps a cron with a minute or hour out of range as written", () => {
    for (const cron of ["0 24 * * *", "60 6 * * *", "60 6 * * 1-5", "0 24 * * 1,4", "123 6 * * *"]) {
      assert.equal(cronText(cron), `${cron} UTC`);
    }
  });

  it("names each day once, in week order", () => {
    assert.equal(cronText("0 6 * * 4,1"), "Mon, Thu at 06:00 UTC");
    assert.equal(cronText("0 6 * * 7,1,0"), "Sun, Mon at 06:00 UTC");
  });
});

describe("cronText on the viewer's clock", () => {
  const zoneBefore = process.env.TZ;
  const winter = new Date("2026-12-01T00:00:00Z");
  const readIn = (zone: string, cron: string, now = winter, zoneNote?: string) => {
    process.env.TZ = zone;

    return cronText(cron, localReading(now, zoneNote));
  };

  after(() => {
    restoreZone(zoneBefore);
  });

  it("reads the time of day in the zone", () => {
    assert.equal(readIn("Asia/Bangkok", "30 7 * * *"), "daily at 14:30");
    assert.equal(readIn("Asia/Bangkok", "30 7 * * 1-5"), "weekdays at 14:30");
    assert.equal(readIn("Asia/Bangkok", "30 7 * * *", winter, " your time"), "daily at 14:30 your time");
  });

  it("moves the weekdays where the zone is already in the next day", () => {
    assert.equal(readIn("Asia/Bangkok", "0 22 * * 1-5"), "Tue, Wed, Thu, Fri, Sat at 05:00");
    assert.equal(readIn("Asia/Bangkok", "0 22 * * 0,6"), "Sun, Mon at 05:00");
  });

  it("names a day once where cron names it twice", () => {
    assert.equal(readIn("Asia/Kolkata", "0 22 * * 0,7"), "Mon at 03:30");
  });

  it("does not roll a time out of range into another one", () => {
    assert.equal(readIn("Europe/Kyiv", "0 24 * * *"), "0 24 * * * UTC");
    assert.equal(readIn("Europe/Kyiv", "60 6 * * *"), "60 6 * * * UTC");
  });

  it("moves the weekdays where the zone is still in the day before", () => {
    assert.equal(readIn("America/New_York", "0 2 * * 1,7"), "Sun, Sat at 21:00");
  });

  it("follows daylight saving at the next run", () => {
    assert.equal(readIn("Europe/Kyiv", "0 6 * * *"), "daily at 08:00");
    assert.equal(readIn("Europe/Kyiv", "0 6 * * *", new Date("2027-06-01T00:00:00Z")), "daily at 09:00");
  });

  it("keeps an interval as it is and labels a form it can't word as UTC", () => {
    assert.equal(readIn("Asia/Bangkok", "*/5 * * * *"), "every 5 min");
    assert.equal(readIn("Asia/Bangkok", "0 6 1 * *"), "0 6 1 * * UTC");
  });
});

describe("zonedCronText", () => {
  it("says a cron on the clock of its own time zone, whatever the viewer's is", () => {
    assert.equal(zonedCronText("30 9 * * *", "Europe/Kyiv"), "daily at 09:30 Europe/Kyiv");
    assert.equal(zonedCronText("0 6 * * 1,4", "Asia/Tokyo"), "Mon, Thu at 06:00 Asia/Tokyo");
    assert.equal(zonedCronText("0 6 1 * *", "Asia/Tokyo"), "0 6 1 * * Asia/Tokyo");
  });
});
