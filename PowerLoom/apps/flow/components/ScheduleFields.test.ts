import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ScheduleFields } from "./ScheduleFields";
import { ScheduleZone } from "./ScheduleZone";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

const render = (cron: string) => renderToStaticMarkup(createElement(ScheduleFields, { schedule: { cron, timeZone: "Europe/Kyiv" }, disabled: false, onChange: () => undefined }));

describe("a schedule's time zone", () => {
  const zone = (browserZone: string | null) => renderToStaticMarkup(createElement(ScheduleZone, { zone: "Europe/Kyiv", browserZone, disabled: false, onUseBrowserZone: () => undefined }));

  it("stays as saved and offers this browser's zone only when it is another one", () => {
    assert.match(zone("Europe/Kyiv"), /Time zone: Europe\/Kyiv<\/p>/);
    assert.match(zone(null), /Time zone: Europe\/Kyiv<\/p>/);
    assert.match(zone("Asia/Tokyo"), /Time zone: Europe\/Kyiv <button type="button">Use Asia\/Tokyo<\/button><\/p>/);
  });
});

describe("the Schedule trigger's line in the menu", () => {
  it("shows how often, the time and the time zone for a weekday schedule", () => {
    const html = render("30 7 * * 1-5");

    assert.match(html, /<option value="weekdays" selected="">Weekdays<\/option>/);
    assert.match(html, /<input type="time" value="07:30"/);
    assert.match(html, /Time zone: Europe\/Kyiv/);
    assert.doesNotMatch(html, /placeholder="0 9 \* \* 1-5"/);
  });

  it("adds the day for a weekly schedule and the step, without a time, for every N hours", () => {
    const weekly = render("0 9 * * 3");
    const hours = render("0 */6 * * *");

    assert.match(weekly, /<option value="3" selected="">Wednesday<\/option>/);
    assert.match(hours, /<option value="6" selected="">6 hours<\/option>/);
    assert.match(hours, /<span>Starting at<\/span><input type="time" value="00:00"/);
    assert.match(render("30 9/6 * * *"), /<input type="time" value="09:30"/);
  });

  it("shows the raw cron for a custom one, and says when it is not five fields", () => {
    assert.match(render("0 9 1 * *"), /<option value="custom" selected="">Custom<\/option>/);
    assert.match(render("0 9 1 * *"), /<input [^>]*value="0 9 1 \* \*"\/>/);
    assert.doesNotMatch(render("0 9 1 * *"), /Five fields/);
    assert.match(render("0 9 1 *"), /Five fields: minute hour day month weekday\./);
  });
});
