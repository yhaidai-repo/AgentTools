import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { closeOrphanedBrowser, closeOrphanedChatBrowser, closeRunBrowser } from "./browserCleanup";

function browserWith(owners: string[]) {
  const closes: string[] = [];
  const client = {
    listCases: async () => ({ ok: true as const, value: owners.map((owner) => ({ owner, case: "login", runId: null, startedAt: "", expiresAt: "", mcpSessionKnown: true, viewport: { width: 1440, height: 900 } })) }),
    closeCase: async (owner: string) => {
      closes.push(owner);

      return { ok: true as const, value: { case: "login", artifacts: [] } };
    },
  };

  return { client, closes };
}

describe("closeRunBrowser", () => {
  it("closes the case the run opened and leaves others alone", async () => {
    const browser = browserWith(["powerloom-run-7", "powerloom-run-8"]);

    const note = await closeRunBrowser(browser.client, 7);
    const none = await closeRunBrowser(browserWith([]).client, 7);

    assert.equal(note, "closed the browser case of powerloom-run-7");
    assert.equal(none, null);
    assert.deepEqual(browser.closes, ["powerloom-run-7"]);
  });
});

describe("closeOrphanedBrowser", () => {
  it("closes every run's case but not a chat's or a person's", async () => {
    const browser = browserWith(["powerloom-run-3", "powerloom-chat-0b5f", "someone"]);

    await closeOrphanedBrowser(browser.client);

    assert.deepEqual(browser.closes, ["powerloom-run-3"]);
  });

  it("leaves the case of a run the runner is running now", async () => {
    const browser = browserWith(["powerloom-run-3", "powerloom-run-4"]);

    const note = await closeOrphanedBrowser(browser.client, new Set(["powerloom-run-3"]));

    assert.equal(note, "closed the browser case of powerloom-run-4");
    assert.deepEqual(browser.closes, ["powerloom-run-4"]);
  });
});

describe("closeOrphanedChatBrowser", () => {
  it("closes a chat's case only", async () => {
    const browser = browserWith(["powerloom-chat-0b5f", "powerloom-run-7"]);

    await closeOrphanedChatBrowser(browser.client);

    assert.deepEqual(browser.closes, ["powerloom-chat-0b5f"]);
  });

  it("says nothing when the service doesn't answer", async () => {
    const client = { listCases: async () => ({ ok: false as const, message: "down", denied: false }), closeCase: async () => ({ ok: false as const, message: "down", denied: false }) };

    assert.equal(await closeOrphanedChatBrowser(client), null);
  });
});
