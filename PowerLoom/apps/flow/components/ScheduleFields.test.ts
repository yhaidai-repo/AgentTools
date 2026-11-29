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
  it("is the shared preset fields, in the menu's own look, with the time zone under them", () => {
    const html = render("30 7 * * 1-5");

    assert.match(html, /<div class="mail-filter" role="group" aria-label="Schedule">/);
    assert.match(html, /<option value="weekdays" selected="">Weekdays<\/option>/);
    assert.match(html, /<input type="time" value="07:30"/);
    assert.match(html, /Time zone: Europe\/Kyiv/);
  });

  it("says a custom cron is not five fields yet, in place of the time zone", () => {
    assert.match(render("0 9 1 *"), /Five fields: minute hour day month weekday\./);
    assert.doesNotMatch(render("0 9 1 *"), /Time zone/);
  });
});
