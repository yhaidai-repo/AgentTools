import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ItemPlan } from "@powerloom/core/src/models/ItemPlan";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PlannedDatesSection } from "../tasks/PlannedDatesSection";
import { PlannedDates } from "./PlannedDates";

const plan: ItemPlan = {
  timeZone: "Europe/Kyiv",
  dates: {
    implementationStart: new Date("2026-11-30T07:00:00Z"),
    result: new Date("2026-12-01T22:30:00Z"),
    boundImplementationStart: new Date("2026-11-30T09:00:00Z"),
    boundResult: new Date("2026-12-03T11:00:00Z"),
    late: false,
  },
};

const html = (value: ItemPlan | null) => renderToStaticMarkup(createElement(PlannedDates, { plan: value }));

describe("PlannedDates", () => {
  it("shows the planned start, the result and its 80 % bound, in UTC until the browser reads them", () => {
    const shown = html(plan).replace(/<\/?time[^>]*>/g, "");

    assert.match(shown, /<b>Planned start<\/b>.*Mon 30 Nov, 07:00 UTC/);
    assert.match(shown, /<b>Planned result<\/b>.*Tue 1 Dec, 22:30 UTC/);
    assert.match(shown, /\(80 %: Thu 3 Dec, 11:00 UTC\)/);
    assert.doesNotMatch(shown, /Europe\/Kyiv/);
    assert.doesNotMatch(shown, /Late/);
  });

  it("marks a late result", () => {
    assert.match(html({ ...plan, dates: { ...plan.dates, late: true } }), /Late for this sprint/);
  });

  it("shows nothing while the schedule holds no time for the item", () => {
    assert.equal(html(null), "");
    assert.equal(renderToStaticMarkup(createElement(PlannedDatesSection, { plan: null })), "");
  });

  it("is its own section on a task's page", () => {
    const shown = renderToStaticMarkup(createElement(PlannedDatesSection, { plan }));

    assert.match(shown, /<h2>Schedule<\/h2>/);
    assert.match(shown, /Planned result/);
  });
});
