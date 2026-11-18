import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ATTACH_LIMIT_BYTES, attachProblemOf } from "./attachLimit";

describe("attachProblemOf", () => {
  it("lets files through that fit together", () => {
    assert.equal(attachProblemOf([{ size: 5 * 1024 * 1024 }, { size: ATTACH_LIMIT_BYTES - 5 * 1024 * 1024 }]), null);
    assert.equal(attachProblemOf([]), null);
  });

  it("names the total and the limit when they do not", () => {
    assert.equal(attachProblemOf([{ size: 12 * 1024 * 1024 }, { size: 11 * 1024 * 1024 }]), "These files are 23.0 MB in all; one attach takes up to 20 MB. Pick fewer or smaller files.");
  });
});
