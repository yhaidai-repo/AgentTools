import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { TaskSchedulePanelProps } from "../models/TaskSchedulePanelProps";
import { TaskSchedulePanel } from "./TaskSchedulePanel";

// The component is JSX; tsx compiles it to React.createElement, so React is in scope when it renders.
Object.assign(globalThis, { React });

const render = (over: Partial<TaskSchedulePanelProps>) => renderToStaticMarkup(createElement(TaskSchedulePanel, { cron: "", onCron: () => undefined, timeZone: "", isEditing: false, enabled: true, ...over }));

describe("the task form's Schedule", () => {
  it("reads a saved schedule in the zone it was saved with: posted and selected, never as UTC, and put in words naming no zone while the browser is not known to be elsewhere", () => {
    const html = render({ cron: "0 9 * * *", timeZone: "Europe/Kyiv", isEditing: true });

    assert.match(html, /<input type="hidden" name="timeZone" value="Europe\/Kyiv"\/>/);
    assert.match(html, /<option value="Europe\/Kyiv" selected="">/);
    assert.match(html, /<span class="cron-words">Every day at 09:00<\/span>/);
    assert.doesNotMatch(html, /\(UTC\)/);
  });

  it("shows an older schedule, which the form hands over as UTC, in UTC", () => {
    const html = render({ cron: "0 7 * * 1", timeZone: "UTC", isEditing: true });

    assert.match(html, /name="timeZone" value="UTC"/);
    assert.match(html, /<span class="cron-words">Every Monday at 07:00<\/span>/);
  });

  it("posts no zone for one task now", () => {
    const html = render({ cron: "", timeZone: "Europe/Kyiv" });

    assert.doesNotMatch(html, /name="timeZone"/);
    assert.doesNotMatch(html, /Time zone/);
  });

  it("waits for this browser's zone for a new schedule instead of showing UTC", () => {
    const html = render({ cron: "0 9 * * *", timeZone: "" });

    assert.match(html, /<input type="hidden" name="timeZone" value=""\/>/);
    assert.doesNotMatch(html, /Time zone/);
    assert.doesNotMatch(html, /UTC/);
  });

  it("says as it is typed that a custom cron ticks more often than every 15 minutes", () => {
    const html = render({ cron: "*/5 * * * *", timeZone: "Europe/Kyiv" });

    assert.match(html, /<p class="mail-filter-hint" role="alert">Runs must be at least 15 minutes apart: every run is a paid one\.<\/p>/);
    assert.match(html, /Not valid: runs must be at least 15 minutes apart/);
    assert.doesNotMatch(html, /Every 5 minutes/);
  });
});
