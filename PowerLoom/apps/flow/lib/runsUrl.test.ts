import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runsUrl } from "./runsUrl";

describe("runsUrl", () => {
  it("is the bare page without filters", () => {
    assert.equal(runsUrl({}), "/runs");
    assert.equal(runsUrl({ agent: "", outcome: "", flow: undefined }), "/runs");
  });

  it("keeps the scope and the choices that are set, and leaves out the empty ones", () => {
    assert.equal(runsUrl({ execution: "FX-7", range: "30d", agent: "", outcome: "failed" }), "/runs?execution=FX-7&range=30d&outcome=failed");
  });

  it("writes the page and size as numbers and escapes what needs it", () => {
    assert.equal(runsUrl({ flow: "a b", page: 2, size: 50 }), "/runs?flow=a+b&page=2&size=50");
  });
});
