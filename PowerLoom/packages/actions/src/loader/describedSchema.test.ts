import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describedSchema } from "./describedSchema";

// `{"description":""}` takes 18 bytes besides the text.
const describedWith = (length: number) => describedSchema(`loaded\n${JSON.stringify({ input: { description: "d".repeat(length) } })}\n`);

describe("a described input schema", () => {
  it("is the last line's, up to the size limit", () => {
    assert.ok(describedWith(64 * 1024 - 18).ok);
  });

  it("is refused above the size limit", () => {
    const refused = { ok: false, error: "The input's JSON Schema is larger than 65536 bytes: describe a smaller input." };

    assert.deepEqual(describedWith(64 * 1024 - 17), refused);
  });

  for (const output of ["", "loaded", `{"input":[]}`, `{"input":null}`, "null"]) {
    it(`is missing in ${JSON.stringify(output)}`, () => {
      assert.match(JSON.stringify(describedSchema(output)), /didn't describe its input/);
    });
  }
});
