import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CoordinationRecord } from "@powerloom/core";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as ui from "../index";
import { CoordinationRecordLists } from "./CoordinationRecordLists";

Object.assign(globalThis, { React });

const HREFS = { run: (id: number) => `/runs/${id}`, task: () => "/tasks/XT-1", pbi: () => "/pbis/1" };
const PLAN = {
  runId: 12,
  updatedAt: "2026-11-26T09:00:00Z",
  items: [{ item: "Check the rule", state: "done" as const }, { item: "Plan <the> export", state: "blocked" as const }, { item: "Build it", state: "pending" as const }],
};
const SETTLED = { what: "The planner plans first.", why: "The cut-off is unclear.", assumption: false, runId: 11, at: "2026-11-26T08:00:00Z" };
const ASSUMED = { what: "Thirty days.", why: "Nobody to ask.", assumption: true, runId: 12, at: "2026-11-26T09:00:00Z" };

function listsOf(record: CoordinationRecord): string[] {
  return renderToStaticMarkup(createElement(CoordinationRecordLists, { record, hrefs: HREFS })).split('<section class="agent-conversation">').slice(1);
}

function rowsOf(list: string): string[] {
  return list.split('<li class="agent-turn">').slice(1);
}

describe("CoordinationRecordLists", () => {
  it("is shared by the run and execution pages", () => {
    assert.equal(ui.CoordinationRecordLists, CoordinationRecordLists);
  });

  it("lists the checklist in order with each item's state, its text kept as text", () => {
    const [plan = ""] = listsOf({ plan: PLAN, decisions: [] });

    assert.match(plan, /Plan <small>1 of 3 done<\/small>/);
    assert.deepEqual(rowsOf(plan).map((row) => row.match(/dot (\w+)[\s\S]*class="coordination-text">([^<]*)<\/span><span class="agent-turn-status">([^<]*)</)?.slice(1)), [
      ["ok", "Check the rule", "done"],
      ["warn", "Plan &lt;the&gt; export", "blocked"],
      ["off", "Build it", "pending"],
    ]);
  });

  it("lists each decision with why and its run, marking only an assumption", () => {
    const [decisions = ""] = listsOf({ plan: null, decisions: [SETTLED, ASSUMED] });
    const [settled = "", assumed = ""] = rowsOf(decisions);

    assert.match(settled, /The planner plans first\.[\s\S]*href="\/runs\/11"[\s\S]*The cut-off is unclear\./);
    assert.doesNotMatch(settled, /assumption/);
    assert.match(assumed, /Thirty days\.[\s\S]*>assumption<[\s\S]*href="\/runs\/12"[\s\S]*Nobody to ask\./);
  });

  it("draws only the list it has", () => {
    assert.deepEqual([listsOf({ plan: PLAN, decisions: [] }).length, listsOf({ plan: null, decisions: [SETTLED] }).length, listsOf({ plan: PLAN, decisions: [SETTLED] }).length], [1, 1, 2]);
  });
});
