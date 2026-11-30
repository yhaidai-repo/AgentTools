import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readAgentScheduleZone } from "./agentScheduleZone";

function dbOf(vaults: { name: string }[], workHours: unknown) {
  const query = { from: () => query, where: () => query, orderBy: () => query, limit: async () => vaults };

  return { select: (columns?: Record<string, unknown>) => (columns ? query : { from: () => ({ where: async () => (workHours === null ? [] : [{ value: workHours }]) }) }) } as never;
}

describe("the agents' schedule zone", () => {
  it("is this PC's zone while there is no vault", async () => {
    assert.equal(await readAgentScheduleZone(dbOf([], null), "Asia/Tokyo"), "Asia/Tokyo");
  });

  it("is the first vault's chosen Work hours zone", async () => {
    assert.equal(await readAgentScheduleZone(dbOf([{ name: "a" }], { timeZone: "Asia/Bangkok", chosen: true }), "Asia/Tokyo"), "Asia/Bangkok");
  });

  it("is this PC's zone for a first vault that chose none", async () => {
    assert.equal(await readAgentScheduleZone(dbOf([{ name: "a" }], null), "Asia/Tokyo"), "Asia/Tokyo");
  });
});
