import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { containing } from "./containing";

describe("containing", () => {
  it("finds a % or _ in the text literally", () => {
    assert.equal(containing("50%_off\\"), "%50\\%\\_off\\\\%");
  });
});
