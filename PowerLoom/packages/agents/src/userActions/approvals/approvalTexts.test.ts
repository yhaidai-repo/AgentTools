import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ITEM_TEXT_LIMITS, type Action } from "@powerloom/core";
import { z } from "zod";
import type { ApprovalCall } from "../models/ApprovalCall";
import { approvalGoal, approvalReason } from "./approvalTexts";
import { inputSummary } from "./inputSummary";

const NOTE_WWW = {
  name: "note-www",
  description: "Writes one notice record into this vault's What-went-wrong log.",
  input: z.object({ title: z.string() }),
  effect: "write",
  needsPersonYes: true,
  declares: { reads: [], writes: ["www.create"], hosts: [], secrets: [] },
  run: async () => ({ ok: true, value: null }),
} as unknown as Action<unknown, unknown>;

function callOf(input: unknown, action = NOTE_WWW): ApprovalCall {
  return { action, input, inputHash: "hash" };
}

describe("the question a person answers before an action runs", () => {
  it("names the action and the input it would run with, not only the action", () => {
    const goal = approvalGoal("Research", callOf({ title: "[E2E smoke] note" }), "for GT-009");

    assert.equal(goal, 'May Research run note-www for GT-009? With: title: "[E2E smoke] note"');
  });

  it("cuts a long input so the question stays within its limit", () => {
    const goal = approvalGoal("Research", callOf({ title: "x".repeat(500), body: "y".repeat(500), more: "z".repeat(500) }), "for GT-009");

    assert.ok(goal.length <= ITEM_TEXT_LIMITS.question);
    assert.match(goal, /^May Research run note-www for GT-009\? With: title: "x+…/);
    assert.match(goal, /…$/);
  });
});

describe("the reason a person is given", () => {
  it("says in plain words what the action wants to do, then its description, and keeps the technical lines out", () => {
    const reason = approvalReason(NOTE_WWW);

    assert.equal(reason, "note-www wants to change data in PowerLoom (www.create). Writes one notice record into this vault's What-went-wrong log. It needs your yes before it runs.");
    assert.doesNotMatch(reason, /Effect:|Reads:|Hosts:|Secrets:/);
  });

  it("names the hosts and secrets an action reaches", () => {
    const action = { ...NOTE_WWW, effect: "read", declares: { reads: [], writes: [], hosts: ["api.example.com"], secrets: ["orders-key"] } } as unknown as Action<unknown, unknown>;

    assert.match(approvalReason(action), /^note-www wants to reach api\.example\.com and use the secret orders-key\./);
  });

  it("stays within its limit", () => {
    const action = { ...NOTE_WWW, description: "d".repeat(600) } as unknown as Action<unknown, unknown>;

    assert.equal(approvalReason(action).length, ITEM_TEXT_LIMITS.why);
  });
});

describe("inputSummary", () => {
  it("lists the fields as name: value, a string quoted and a number or flag bare", () => {
    assert.equal(inputSummary({ id: 7, dryRun: false, note: "hi" }, 200), 'id: 7; dryRun: false; note: "hi"');
  });

  it("says none for a missing value and no input for an empty object", () => {
    assert.equal(inputSummary({ parent: null }, 200), "parent: none");
    assert.equal(inputSummary({}, 200), "no input");
  });

  it("shows a nested value as JSON and cuts each value and the whole line", () => {
    assert.equal(inputSummary({ ids: [1, 2] }, 200), "ids: [1,2]");
    assert.equal(inputSummary({ text: "a".repeat(100) }, 200).length, "text: ".length + 60);
    assert.equal(inputSummary({ a: "bbbbbbbbbb" }, 8), 'a: "bbb…');
  });

  it("reads a plain value that is not an object", () => {
    assert.equal(inputSummary("hello", 50), '"hello"');
  });
});
