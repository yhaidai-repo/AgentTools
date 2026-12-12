import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { recordingHref } from "./recordingHref";

describe("recordingHref", () => {
  it("adds the case and the file's path to the run's address, encoding each part", () => {
    assert.equal(recordingHref("/runs/8238", { caseName: "AC2 form", file: "shots/after 1.png" }), "/runs/8238/recordings/AC2%20form/shots/after%201.png");
  });
});
