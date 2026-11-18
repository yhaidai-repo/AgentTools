import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReviewRow } from "@/models/ReviewRow";
import { CommentCounts } from "./ReviewTable";

Object.assign(globalThis, { React });

const row = (open: number, total: number, reviewedAt: Date | null = new Date("2026-11-18T08:00:00Z")) => ({ comments: { open, answered: 0, total }, review: { reviewedAt } }) as unknown as ReviewRow;
const html = (value: ReviewRow) => renderToStaticMarkup(createElement(CommentCounts, { row: value }));

describe("CommentCounts", () => {
  it("counts the handled comments out of all: nothing open is complete", () => {
    assert.match(html(row(0, 4)), />4 \/ 4</);
    assert.match(html(row(0, 4)), /title="None open"/);
  });

  it("shows fewer handled while some are open, in amber, and says how many are open", () => {
    const shown = html(row(3, 4));

    assert.match(shown, /class="text-warn"/);
    assert.match(shown, />1 \/ 4</);
    assert.match(shown, /title="3 still open"/);
  });

  it("shows a dash for a PR not reviewed yet", () => {
    assert.match(html(row(0, 0, null)), /–/);
  });
});
