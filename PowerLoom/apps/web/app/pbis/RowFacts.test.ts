import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { BacklogGroup } from "@/models/BacklogGroup";
import type { BacklogRow } from "@/models/BacklogRow";
import { RowFacts } from "./PbiTable";

Object.assign(globalThis, { React });

const row = (assignedTo: string | null) => ({ type: "Product Backlog Item", source: "ado", adoState: "In Progress", iterationPath: null, priority: 1, assignedTo, bugSource: null }) as unknown as BacklogRow;
const group = { parentMatches: true, children: [] } as unknown as BacklogGroup;
const html = (assignedTo: string | null) => renderToStaticMarkup(createElement(RowFacts, { row: row(assignedTo), group }));

describe("RowFacts", () => {
  it("shows who the item is assigned to by name, with the full address on hover", () => {
    const shown = html("yaroslav.haidai@example.com");

    assert.match(shown, /title="Assigned to yaroslav\.haidai@example\.com">Yaroslav Haidai</);
  });

  it("shows nobody for an unassigned item", () => {
    assert.doesNotMatch(html(null), /Assigned to/);
  });
});
