import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { timeZoneChoices } from "@powerloom/ui";
import { ScheduleFields } from "./ScheduleFields";
import { ScheduleZone } from "./ScheduleZone";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

const render = (cron: string) => renderToStaticMarkup(createElement(ScheduleFields, { schedule: { cron, timeZone: "Europe/Kyiv" }, disabled: false, onChange: () => undefined }));

describe("a schedule's time zone", () => {
  const choices = timeZoneChoices(new Date("2026-01-15T12:00:00Z"), "Europe/Kyiv");
  const zone = (browserZone: string | null) => renderToStaticMarkup(createElement(ScheduleZone, { zone: "Europe/Kyiv", choices, browserZone, disabled: false, onChange: () => undefined }));

  it("is picked from the zones the work hours offer, the saved one selected", () => {
    assert.match(zone(null), /<option value="Europe\/Kyiv" selected="">Europe\/Kyiv \(UTC\+02:00\)<\/option>/);
    assert.match(zone(null), /<option value="Asia\/Tokyo">/);
  });

  it("offers this browser's zone only when it is another one", () => {
    assert.doesNotMatch(zone("Europe/Kyiv"), /<button/);
    assert.doesNotMatch(zone(null), /<button/);
    assert.match(zone("Asia/Tokyo"), /<button type="button">Use Asia\/Tokyo<\/button>/);
  });
});

describe("the Schedule trigger's line in the menu", () => {
  it("shows how often, the time and the time zone for a weekday schedule", () => {
    const html = render("30 7 * * 1-5");

    assert.match(html, /<option value="weekdays" selected="">Weekdays<\/option>/);
    assert.match(html, /<input type="time" value="07:30"/);
    assert.match(html, /<option value="Europe\/Kyiv" selected="">/);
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
    assert.match(render("0 9 1 * *"), /<input [^>]*value="0 9 1 \* \*"/);
    assert.doesNotMatch(render("0 9 1 * *"), /role="alert"/);
    assert.match(render("0 9 1 *"), /Five fields: minute hour day month weekday\./);
  });

  it("says as it is typed that a custom cron runs closer than 15 minutes, and keeps the time zone in view", () => {
    const html = render("* * * * *");

    assert.match(html, /<p class="mail-filter-hint" role="alert">Runs must be at least 15 minutes apart: every run is a paid one\.<\/p>/);
    assert.match(html, /aria-invalid="true"/);
    assert.match(html, /<span>Time zone<\/span>/);
    assert.doesNotMatch(render("*/15 * * * *"), /role="alert"/);
  });
});
