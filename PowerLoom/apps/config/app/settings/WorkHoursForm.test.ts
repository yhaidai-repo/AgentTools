import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { workHoursViewOf } from "@powerloom/core";
import { timeZoneChoices } from "@powerloom/ui";
import { WorkHoursForm } from "./WorkHoursForm";

const BANGKOK_SELECTED = /<option value="Asia\/Bangkok" selected="">/;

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

it("shows this PC's zone while the vault chose no work hours", () => {
  const html = render(null);

  assert.match(html, BANGKOK_SELECTED);
});

it("shows this PC's zone too while the default hours were saved as they are", () => {
  assert.match(render({ timeZone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" }), BANGKOK_SELECTED);
});

it("shows the zone the vault chose", () => {
  const html = render({ timeZone: "Europe/Kyiv" });

  assert.match(html, /<option value="Europe\/Kyiv" selected="">/);
});

it("shows a saved UTC, whatever the default values", () => {
  const html = render({ timeZone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00", chosen: true });

  assert.match(html, /<option value="UTC" selected="">/);
});
