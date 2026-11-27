import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ItemPlan } from "@powerloom/core/src/models/ItemPlan";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PlannedDatesSection } from "../tasks/PlannedDatesSection";
import { PlannedDates } from "./PlannedDates";

// 22:30 UTC is already the next day in Kyiv.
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
  it("shows the planned start, the result and its 80 % bound in the work hours' time zone", () => {
    const shown = html(plan);

    assert.match(shown, /<b>Planned start<\/b>.*Mon 30 Nov, 09:00/);
    assert.match(shown, /<b>Planned result<\/b>.*Wed 2 Dec, 00:30/);
    assert.match(shown, /\(80 %: Thu 3 Dec, 13:00\)/);
    assert.match(shown, /Times in Europe\/Kyiv/);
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
