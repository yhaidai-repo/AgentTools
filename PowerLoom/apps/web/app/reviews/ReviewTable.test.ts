import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReviewRow } from "@/models/ReviewRow";
import { CommentCounts } from "./ReviewTable";

Object.assign(globalThis, { React });

const row = (open: number, answered: number, total: number, reviewedAt: Date | null = new Date("2026-11-18T08:00:00Z")) => ({ comments: { open, answered, total }, review: { reviewedAt } }) as unknown as ReviewRow;
const html = (value: ReviewRow) => renderToStaticMarkup(createElement(CommentCounts, { row: value }));

describe("CommentCounts", () => {
  it("counts the comments that are done out of all: nothing open or answered is complete", () => {
    assert.match(html(row(0, 0, 4)), />4 \/ 4</);
    assert.match(html(row(0, 0, 4)), /title="All done"/);
    assert.doesNotMatch(html(row(0, 0, 4)), /text-warn|answered</);
  });

  it("does not count open comments as done, shows the count in amber and says they wait for you", () => {
    const shown = html(row(3, 0, 4));

    assert.match(shown, /class="text-warn">1 \/ 4</);
    assert.match(shown, /title="3 open: waiting for you"/);
  });

  it("does not count answered comments as done, but says them in grey on their own line and does not turn the count amber", () => {
    const shown = html(row(0, 2, 6));

    assert.match(shown, />4 \/ 6</);
    assert.doesNotMatch(shown, /text-warn/);
    assert.match(shown, /<small class="comments-answered">2 answered<\/small>/);
    assert.match(shown, /title="2 answered: the next review run reads the answer"/);
  });

  it("says both when some are open and some answered; only the open ones are amber", () => {
    const shown = html(row(1, 2, 5));

    assert.match(shown, /class="text-warn">2 \/ 5</);
    assert.match(shown, /2 answered/);
    assert.match(shown, /title="1 open: waiting for you, 2 answered: the next review run reads the answer"/);
  });

  it("shows a dash for a PR not reviewed yet", () => {
    assert.match(html(row(0, 0, 0, null)), /–/);
  });
});
