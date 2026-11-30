import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runPagePath } from "./runPagePath";

describe("runPagePath", () => {
  it("is the run's page under Agents, which also names the vault of a run that belongs to another one", () => {
    assert.equal(runPagePath("7905"), "/agents/runs/7905");
  });

  it("is none for an id that is no run number, so the route says not found instead of redirecting somewhere odd", () => {
    for (const id of ["", "0", "-3", "7.5", "7905/export", "abc", "07"]) {
      assert.equal(runPagePath(id), null, id);
    }
  });
});
