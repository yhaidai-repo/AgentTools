import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { continueResultOf } from "./continueResultOf";

describe("the result of opening a chat", () => {
  it("carries the link and the prompt to copy", () => {
    assert.deepEqual(continueResultOf({ ok: true, value: { url: "claude://x", clipboardText: "Read it" } }), { ok: true, message: "Opening the chat…", link: "claude://x", clipboardText: "Read it" });
  });

  it("carries the refusal and no link", () => {
    assert.deepEqual(continueResultOf({ ok: false, error: "No agent app." }), { ok: false, message: "No agent app.", link: null });
  });
});
