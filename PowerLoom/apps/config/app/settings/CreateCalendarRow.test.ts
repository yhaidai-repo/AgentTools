import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ActionResult } from "@powerloom/ui";
import { CreateCalendarRow } from "./CreateCalendarRow";

const API_OFF: ActionResult = {
  ok: false,
  message: "Google Calendar API is off in your Google Cloud project. Enable it, then try again.",
  pageLink: { href: "https://console.developers.google.com/apis/api/calendar-json.googleapis.com/overview?project=1", label: "Enable it" },
};

function render(result: ActionResult | null, isCreating = false, hasCalendar = false): string {
  // Match the isolated JSX runner's React binding without changing Next's component compilation.
  const previous = Reflect.get(globalThis, "React");

  Reflect.set(globalThis, "React", React);

  try {
    return renderToStaticMarkup(createElement(CreateCalendarRow, { result, isCreating, hasCalendar }));
  } finally {
    if (previous === undefined) {
      Reflect.deleteProperty(globalThis, "React");
    } else {
      Reflect.set(globalThis, "React", previous);
    }
  }
}

it("shows the error with its Enable it link", () => {
  const html = render(API_OFF);

  assert.match(html, /Google Calendar API is off in your Google Cloud project\. Enable it, then try again\./);
  assert.match(html, /<a href="https:\/\/console\.developers\.google\.com\/apis\/api\/calendar-json\.googleapis\.com\/overview\?project=1" target="_blank" rel="noopener noreferrer">Enable it<\/a>/);
});

it("puts the answer on its own line, outside the row that holds the button", () => {
  const html = render(API_OFF);
  const row = html.match(/<div class="actions">(.*?)<\/div>/)?.[1] ?? "";

  assert.match(row, /^<button [^>]*>Create calendar now<\/button>$/);
  assert.match(html, /<\/div><p class="action-answer"><span class="result-error">/);
});

it("shows a button alone while nothing was answered", () => {
  assert.equal(render(null).includes("action-answer"), false);
});

it("keeps an action's button text on one line", () => {
  const css = readFileSync(new URL("../../../../packages/ui/src/app-base.css", import.meta.url), "utf8");

  assert.match(css, /\.actions > button \{[^}]*white-space: nowrap;/);
});

it("names the button as a repair once the calendar exists", () => {
  const html = render(null, false, true);

  assert.match(html, /Re-create if deleted/);
  assert.equal(html.includes("Create calendar now"), false);
});
