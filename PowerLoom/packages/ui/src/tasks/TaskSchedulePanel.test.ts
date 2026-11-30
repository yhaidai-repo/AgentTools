import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { TaskSchedulePanelProps } from "../models/TaskSchedulePanelProps";
import { TaskSchedulePanel } from "./TaskSchedulePanel";

// The component is JSX; tsx compiles it to React.createElement, so React is in scope when it renders.
Object.assign(globalThis, { React });

const render = (over: Partial<TaskSchedulePanelProps>) => renderToStaticMarkup(createElement(TaskSchedulePanel, { cron: "", onCron: () => undefined, scheduleZone: "Europe/Kyiv", isEditing: false, enabled: true, ...over }));

describe("the task form's Schedule", () => {
  it("has no time zone control, posts none, and puts the schedule in words that name no zone", () => {
    const html = render({ cron: "0 9 * * *", isEditing: true });

    assert.match(html, /<input type="hidden" name="cron" value="0 9 \* \* \*"\/>/);
    assert.match(html, /<span class="cron-words">Every day at 09:00<\/span>/);
    assert.doesNotMatch(html, /name="timeZone"/);
    assert.doesNotMatch(html, /Time zone|<select[^>]*>\s*<option value="Europe/);
    assert.doesNotMatch(html, /\(UTC\)|your time|Europe\/Kyiv/);
  });

  it("shows a weekly schedule in words without a label after the time", () => {
    const html = render({ cron: "0 7 * * 1", isEditing: true });

    assert.match(html, /<span class="cron-words">Every Monday at 07:00<\/span>/);
  });

  it("shows no time zone and posts none for one task now", () => {
    const html = render({ cron: "" });

    assert.doesNotMatch(html, /name="timeZone"/);
    assert.doesNotMatch(html, /Time zone/);
  });

  it("says as it is typed that a custom cron ticks more often than every 15 minutes", () => {
    const html = render({ cron: "*/5 * * * *" });

    assert.match(html, /<p class="mail-filter-hint" role="alert">Runs must be at least 15 minutes apart: every run is a paid one\.<\/p>/);
    assert.match(html, /Not valid: runs must be at least 15 minutes apart/);
    assert.doesNotMatch(html, /Every 5 minutes/);
  });
});
