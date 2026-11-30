import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { offeredTo } from "./customActionOffer";

describe("offeredTo", () => {
  it("names chats and agent runs for an action that needs a person's yes, and says where each asks", () => {
    const text = offeredTo("write", true);

    assert.match(text, /^Chats and agent runs\./);
    assert.match(text, /a chat asks you in the conversation, a run raises a question on its task/);
    assert.doesNotMatch(text, /only/i);
  });

  it("names chats and agent runs for a write that asks nothing", () => {
    assert.equal(offeredTo("write", false), "Chats and agent runs, with no yes asked.");
  });

  it("adds agent sessions for a read that asks nothing", () => {
    assert.equal(offeredTo("read", false), "Chats, agent runs and agent sessions, with no yes asked.");
  });
});
