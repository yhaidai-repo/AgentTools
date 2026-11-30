import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { GoogleCalendarValues } from "@/models/GoogleCalendarValues";
import { CalendarStatusLines } from "./CalendarStatusLines";

function render(values: GoogleCalendarValues): string {
  // Match the isolated JSX runner's React binding without changing Next's component compilation.
  const previous = Reflect.get(globalThis, "React");

  Reflect.set(globalThis, "React", React);

  try {
    return renderToStaticMarkup(createElement(CalendarStatusLines, { values }));
  } finally {
    if (previous === undefined) {
      Reflect.deleteProperty(globalThis, "React");
    } else {
      Reflect.set(globalThis, "React", previous);
    }
  }
}

it("shows the state as one block of normal text, not muted hints", () => {
  const html = render({ enabled: true, signIn: "withCalendar", hasCalendar: false, lastPush: null });

  assert.match(html, /^<div class="status-lines"><p>Signed in with Calendar allowed\.<\/p><p>PowerLoom calendar: not created yet\.<\/p><p>No schedule written to it yet\.<\/p><\/div>$/);
  assert.equal(html.includes("hint"), false);
});
