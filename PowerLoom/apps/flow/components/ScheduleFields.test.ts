import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ScheduleFields } from "./ScheduleFields";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

const render = (cron: string, isUnsaved = false) => renderToStaticMarkup(createElement(ScheduleFields, { schedule: { cron, timeZone: "Europe/Kyiv" }, disabled: false, isUnsaved, onChange: () => undefined }));

describe("the Schedule trigger's line in the menu", () => {
  it("is the shared preset fields in the menu's own look, with the saved time zone selected", () => {
    const html = render("30 7 * * 1-5");

    assert.match(html, /<div class="mail-filter schedule-fields" role="group" aria-label="Schedule">/);
    assert.match(html, /<option value="weekdays" selected="">Weekdays<\/option>/);
    assert.match(html, /<input type="time" value="07:30"/);
    assert.match(html, /<option value="Europe\/Kyiv" selected="">/);
  });

  it("says as it is typed that a custom cron runs closer than 15 minutes, and keeps the time zone in view", () => {
    const html = render("* * * * *");

    assert.match(html, /<p class="mail-filter-hint" role="alert">Runs must be at least 15 minutes apart: every run is a paid one\.<\/p>/);
    assert.match(html, /<span>Time zone<\/span>/);
  });

  it("says a changed schedule is not saved yet, and says nothing once it is", () => {
    assert.match(render("0 9 * * *", true), /<span class="schedule-unsaved">Not saved yet: it applies when you save the flow\.<\/span>/);
    assert.doesNotMatch(render("0 9 * * *", false), /schedule-unsaved/);
  });

  it("starts a flow without a schedule on every day at 09:00", () => {
    const html = renderToStaticMarkup(createElement(ScheduleFields, { schedule: null, disabled: false, isUnsaved: false, onChange: () => undefined }));

    assert.match(html, /<input type="time" value="09:00"/);
  });
});
