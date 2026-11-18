import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { flowViewOf } from "./flowView";

describe("flowViewOf", () => {
  it("opens on the list when nothing asks for another view", () => {
    assert.equal(flowViewOf(undefined, undefined, false), "list");
    assert.equal(flowViewOf("grid", "wall", false), "list");
  });

  it("opens on the view the cookie remembers", () => {
    assert.equal(flowViewOf(undefined, "canvas", false), "canvas");
    assert.equal(flowViewOf(undefined, "list", false), "list");
  });

  it("lets the address win over the cookie", () => {
    assert.equal(flowViewOf("list", "canvas", false), "list");
    assert.equal(flowViewOf("canvas", "list", false), "canvas");
  });

  it("opens a flow the address names on the canvas, unless the address says the list", () => {
    assert.equal(flowViewOf(undefined, "list", true), "canvas");
    assert.equal(flowViewOf("list", undefined, true), "list");
  });
});
