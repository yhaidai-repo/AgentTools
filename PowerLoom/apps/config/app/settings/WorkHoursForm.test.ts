import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { workHoursViewOf } from "@powerloom/core";
import { timeZoneChoices } from "@powerloom/ui";
import { timeZoneLabel } from "./timeZoneLabel";
import { WorkHoursForm } from "./WorkHoursForm";

const FROM_THIS_PC = /Time zone \(from this PC\)/;

function render(stored: Parameters<typeof workHoursViewOf>[0]): string {
  const view = workHoursViewOf(stored, "Asia/Bangkok");
  // Match the isolated JSX runner's React binding without changing Next's component compilation.
  const previous = Reflect.get(globalThis, "React");

  Reflect.set(globalThis, "React", React);

  try {
    return renderToStaticMarkup(createElement(WorkHoursForm, { view, timeZones: timeZoneChoices(new Date(), view.hours.timeZone) }));
  } finally {
    if (previous === undefined) {
      Reflect.deleteProperty(globalThis, "React");
    } else {
      Reflect.set(globalThis, "React", previous);
    }
  }
}

it("shows this PC's zone, and says so, while the vault chose no work hours", () => {
  const html = render(null);

  assert.match(html, FROM_THIS_PC);
  assert.match(html, /<option value="Asia\/Bangkok" selected="">/);
});

it("says so too while the default hours were saved as they are", () => {
  assert.match(render({ timeZone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" }), FROM_THIS_PC);
});

it("shows the zone the vault chose without the note", () => {
  const html = render({ timeZone: "Europe/Kyiv" });

  assert.doesNotMatch(html, /from this PC/);
  assert.match(html, /<option value="Europe\/Kyiv" selected="">/);
});

it("shows a saved UTC without the note, whatever the default values", () => {
  const html = render({ timeZone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00", chosen: true });

  assert.doesNotMatch(html, FROM_THIS_PC);
  assert.match(html, /<option value="UTC" selected="">/);
});

it("drops the note once another zone is picked", () => {
  assert.equal(timeZoneLabel("Asia/Bangkok", "Asia/Bangkok", true), "Time zone (from this PC)");
  assert.equal(timeZoneLabel("Europe/Kyiv", "Asia/Bangkok", true), "Time zone");
  assert.equal(timeZoneLabel("Asia/Bangkok", "Asia/Bangkok", false), "Time zone");
});
