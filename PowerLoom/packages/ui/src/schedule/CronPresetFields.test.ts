import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { timeZoneChoices } from "../lib/timeZones";
import type { CronPresetFieldsProps } from "../models/CronPresetFieldsProps";
import { CronPresetFields } from "./CronPresetFields";
import { ScheduleZone } from "./ScheduleZone";

// The component is JSX; tsx compiles it to React.createElement, so React is in scope when it renders.
Object.assign(globalThis, { React });

const render = (cron: string, over: Partial<CronPresetFieldsProps> = {}) => renderToStaticMarkup(createElement(CronPresetFields, { cron, className: "fields", onChange: () => undefined, ...over }));

const zoned = { zone: "Europe/Kyiv", onZone: () => undefined };

describe("the preset schedule fields", () => {
  it("show how often, the time and the time zone for a weekday schedule", () => {
    const html = render("30 7 * * 1-5", zoned);

    assert.match(html, /<option value="weekdays" selected="">Weekdays<\/option>/);
    assert.match(html, /<input type="time" value="07:30"/);
    assert.match(html, /<option value="Europe\/Kyiv" selected="">/);
    assert.doesNotMatch(html, /placeholder="0 9 \* \* 1-5"/);
  });

  it("add the day for a weekly schedule and the step, with a start time, for every N hours", () => {
    const weekly = render("0 9 * * 3");
    const hours = render("0 */6 * * *");

    assert.match(weekly, /<option value="3" selected="">Wednesday<\/option>/);
    assert.match(hours, /<option value="6" selected="">6 hours<\/option>/);
    assert.match(hours, /<span>Starting at<\/span><input type="time" value="00:00"/);
    assert.match(render("30 9/6 * * *"), /<input type="time" value="09:30"/);
  });

  it("show the raw cron for a custom one, and say when it is not five fields, with the time zone still in view", () => {
    assert.match(render("0 9 1 * *"), /<option value="custom" selected="">Custom<\/option>/);
    assert.match(render("0 9 1 * *"), /<input [^>]*value="0 9 1 \* \*"/);
    assert.doesNotMatch(render("0 9 1 * *"), /role="alert"/);
    assert.match(render("0 9 1 *", zoned), /Five fields: minute hour day month weekday\./);
    assert.match(render("0 9 1 *", zoned), /<span>Time zone<\/span>/);
  });

  it("say as it is typed that a custom cron runs closer than 15 minutes", () => {
    const html = render("* * * * *");

    assert.match(html, /<p class="mail-filter-hint" role="alert">Runs must be at least 15 minutes apart: every run is a paid one\.<\/p>/);
    assert.match(html, /aria-invalid="true"/);
    assert.doesNotMatch(render("*/15 * * * *"), /role="alert"/);
  });

  it("offer a first choice for no schedule when the host gives its label, shown for an empty cron with nothing else", () => {
    const html = render("", { offLabel: "Once, now", ...zoned });

    assert.match(html, /<option value="off" selected="">Once, now<\/option>/);
    assert.doesNotMatch(html, /type="time"/);
    assert.doesNotMatch(html, /Time zone/);
    assert.doesNotMatch(render("0 9 * * *", { offLabel: "Once, now" }), /value="off" selected/);
    assert.doesNotMatch(render("0 9 * * *"), /value="off"/);
  });
});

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
