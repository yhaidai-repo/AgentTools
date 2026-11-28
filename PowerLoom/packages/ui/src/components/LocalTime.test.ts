import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LocalNote } from "./LocalNote";
import { LocalText } from "./LocalText";
import { LocalTime } from "./LocalTime";
import { TimeAgo } from "./TimeAgo";

const date = "2026-11-30T22:30:00.000Z";

describe("a time as the server renders it", () => {
  it("is labelled UTC, in the text and in the tooltip", () => {
    const opening = `<time dateTime="${date}" title="2026-11-30 22:30 UTC">`;

    assert.equal(renderToStaticMarkup(createElement(LocalTime, { date })), `${opening}2026-11-30 22:30 UTC</time>`);
    assert.equal(renderToStaticMarkup(createElement(LocalTime, { date, shows: "clock" })), `${opening}22:30 UTC</time>`);
    assert.ok(renderToStaticMarkup(createElement(TimeAgo, { date })).startsWith(opening));
  });

  it("names what the time is in the tooltip when a label is given", () => {
    const markup = renderToStaticMarkup(createElement(TimeAgo, { date, label: "Last activity" }));

    assert.ok(markup.startsWith(`<time dateTime="${date}" title="Last activity: 2026-11-30 22:30 UTC">`));
  });

  it("shows a dash without a date", () => {
    for (const component of [LocalTime, TimeAgo]) {
      assert.equal(renderToStaticMarkup(createElement(component, { date: null })), "–");
      assert.equal(renderToStaticMarkup(createElement(component, { date: "" })), "–");
    }
  });

  it("keeps a message's stamp as stored", () => {
    assert.equal(renderToStaticMarkup(createElement(LocalText, { text: "resets at 2026-11-10 15:00 UTC" })), "resets at 2026-11-10 15:00 UTC");
  });

  it("keeps an error as stored in its tooltip, whole where the text is only its beginning", () => {
    const stored = "no answer since 2026-10-16 12:19:13Z, twice";

    assert.equal(renderToStaticMarkup(createElement(LocalNote, { text: stored })), `<span title="${stored}">${stored}</span>`);
    assert.equal(renderToStaticMarkup(createElement(LocalNote, { text: "no answer…", stored })), `<span title="${stored}">no answer…</span>`);
  });
});
