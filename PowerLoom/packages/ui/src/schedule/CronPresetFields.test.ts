import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CronPresetFieldsProps } from "../models/CronPresetFieldsProps";
import { CronPresetFields } from "./CronPresetFields";

// The component is JSX; tsx compiles it to React.createElement, so React is in scope when it renders.
Object.assign(globalThis, { React });

const render = (cron: string, over: Partial<CronPresetFieldsProps> = {}) => renderToStaticMarkup(createElement(CronPresetFields, { cron, className: "fields", onChange: () => undefined, ...over }));

describe("the preset schedule fields", () => {
  it("show how often and the time, and no time zone, for a weekday schedule", () => {
    const html = render("30 7 * * 1-5");

    assert.match(html, /<option value="weekdays" selected="">Weekdays<\/option>/);
    assert.match(html, /<input type="time" value="07:30"/);
    assert.doesNotMatch(html, /Time zone|<option value="Europe\/Kyiv"/);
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

  it("show the raw cron for a custom one, and say when it is not five fields", () => {
    assert.match(render("0 9 1 * *"), /<option value="custom" selected="">Custom<\/option>/);
    assert.match(render("0 9 1 * *"), /<input [^>]*value="0 9 1 \* \*"/);
    assert.doesNotMatch(render("0 9 1 * *"), /role="alert"/);
    assert.match(render("0 9 1 *"), /Five fields: minute hour day month weekday\./);
    assert.doesNotMatch(render("0 9 1 *"), /Time zone/);
  });

  it("say as it is typed that a custom cron runs closer than 15 minutes", () => {
    const html = render("* * * * *");

    assert.match(html, /<p class="mail-filter-hint" role="alert">Runs must be at least 15 minutes apart: every run is a paid one\.<\/p>/);
    assert.match(html, /aria-invalid="true"/);
    assert.doesNotMatch(render("*/15 * * * *"), /role="alert"/);
  });

  it("offer a first choice for no schedule when the host gives its label, shown for an empty cron with nothing else", () => {
    const html = render("", { offLabel: "Once, now" });

    assert.match(html, /<option value="off" selected="">Once, now<\/option>/);
    assert.doesNotMatch(html, /type="time"/);
    assert.doesNotMatch(html, /Time zone/);
    assert.doesNotMatch(render("0 9 * * *", { offLabel: "Once, now" }), /value="off" selected/);
    assert.doesNotMatch(render("0 9 * * *"), /value="off"/);
  });
});
