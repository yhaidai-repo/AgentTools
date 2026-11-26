import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { OWNER_PREFIX_ENV, type SandboxClient } from "@powerloom/sandbox";
import { closeOrphanedBrowser, closeOrphanedChatBrowser } from "./browser/browserCleanup";
import { stopOrphanedChatStack, stopOrphanedStack } from "./devHubCleanup";
import { chatOwner, chatOwnerPrefix, runOwnerPrefix, stackOwner } from "./devHubTools";
import { removeOrphanedSandboxes, removeRunSandbox } from "./sandbox/sandboxCleanup";

const LIVE_RUN = "powerloom-run-5";
const LIVE_CHAT = "powerloom-chat-abc";

function browserOf(owners: string[]) {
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

// A sandbox service as the runner calls it: list and removal by prefix see only what starts with it.
function sandboxOf(owners: string[]) {
  const calls: string[] = [];
  const removed: string[] = [];

  const client: Pick<SandboxClient, "removeOwned" | "removeByPrefix" | "list"> = {
    removeOwned: async (owner) => {
      removed.push(owner);

      return { ok: true, value: { owners: owners.filter((candidate) => candidate === owner) } };
    },
    removeByPrefix: async (prefix) => {
      calls.push(`prefix ${prefix}`);
      removed.push(...owners.filter((owner) => owner.startsWith(prefix)));

      return { ok: true, value: { owners: owners.filter((owner) => owner.startsWith(prefix)) } };
    },
    list: async (prefix) => ({ ok: true, value: owners.filter((owner) => owner.startsWith(prefix)).map((owner, index) => ({ id: `sb-${index}`, owner, expiresAt: "2026-11-03T00:00:00Z" })) }),
  };

  return { client, calls, removed };
}

function devHubOwnedBy(owner: string) {
  const stops: string[] = [];

  const client = {
    status: async () => ({ ok: true as const, value: { phase: "ready" as const, running: true, requestedServices: [], branch: null, startedAt: null, expiresAt: null, exitCode: null, owner, services: [], output: [] } }),
    stop: async (name: string) => {
      stops.push(name);

      return { ok: true as const, value: { output: [] } };
    },
  };

  return { client, stops };
}

describe("the owner prefix", () => {
  let saved: string | undefined;

  beforeEach(() => {
    saved = process.env[OWNER_PREFIX_ENV];
    delete process.env[OWNER_PREFIX_ENV];
  });

  afterEach(() => {
    if (saved === undefined) {
      delete process.env[OWNER_PREFIX_ENV];
    } else {
      process.env[OWNER_PREFIX_ENV] = saved;
    }
  });

  it("leaves every owner name as it always was while it is empty", () => {
    assert.equal(stackOwner(7), "powerloom-run-7");
    assert.equal(chatOwner("0b5f"), "powerloom-chat-0b5f");
    assert.equal(runOwnerPrefix(), "powerloom-run-");
    assert.equal(chatOwnerPrefix(), "powerloom-chat-");

    process.env[OWNER_PREFIX_ENV] = "";

    assert.equal(stackOwner(7), "powerloom-run-7");
  });

  it("goes in front of the run and chat owner names", () => {
    process.env[OWNER_PREFIX_ENV] = "flowdev-";

    assert.equal(stackOwner(7), "flowdev-powerloom-run-7");
    assert.equal(chatOwner("0b5f"), "flowdev-powerloom-chat-0b5f");
    assert.equal(runOwnerPrefix(), "flowdev-powerloom-run-");
    assert.equal(chatOwnerPrefix(), "flowdev-powerloom-chat-");
  });

  it("makes a prefixed stack's start sweeps leave the unprefixed owners alone", async () => {
    process.env[OWNER_PREFIX_ENV] = "flowdev-";

    const ours = stackOwner(5);
    const browser = browserOf([LIVE_RUN, LIVE_CHAT, ours, chatOwner("abc")]);
    const sandbox = sandboxOf([LIVE_RUN, ours]);
    const liveStack = devHubOwnedBy(LIVE_RUN);
    const ownStack = devHubOwnedBy(ours);
    const liveChatStack = devHubOwnedBy(LIVE_CHAT);
    const ownChatStack = devHubOwnedBy(chatOwner("abc"));

    await closeOrphanedBrowser(browser.client);
    await closeOrphanedChatBrowser(browser.client);
    await removeOrphanedSandboxes(sandbox.client);
    await stopOrphanedStack(liveStack.client);
    await stopOrphanedStack(ownStack.client);
    await stopOrphanedChatStack(liveChatStack.client);
    await stopOrphanedChatStack(ownChatStack.client);

    assert.deepEqual(browser.closes, [ours, chatOwner("abc")]);
    assert.deepEqual(sandbox.calls, ["prefix flowdev-powerloom-run-"]);
    assert.deepEqual(sandbox.removed, [ours]);
    assert.deepEqual([...liveStack.stops, ...liveChatStack.stops], []);
    assert.deepEqual(ownStack.stops, [ours]);
    assert.deepEqual(ownChatStack.stops, [chatOwner("abc")]);
  });

  it("makes the unprefixed stack's start sweeps leave a prefixed stack's owners alone", async () => {
    const other = "flowdev-powerloom-run-5";
    const sandbox = sandboxOf([LIVE_RUN, other]);
    const browser = browserOf([LIVE_RUN, other]);
    const otherStack = devHubOwnedBy(other);

    await removeOrphanedSandboxes(sandbox.client);
    await closeOrphanedBrowser(browser.client);
    await stopOrphanedStack(otherStack.client);

    assert.deepEqual(sandbox.removed, [LIVE_RUN]);
    assert.deepEqual(browser.closes, [LIVE_RUN]);
    assert.deepEqual(otherStack.stops, []);
  });

  it("keeps a prefixed stack's runs' sandboxes when the sweep lists them, and ends a run's own by its prefixed name", async () => {
    process.env[OWNER_PREFIX_ENV] = "flowdev-";

    const sandbox = sandboxOf([LIVE_RUN, stackOwner(5), stackOwner(6)]);

    await removeOrphanedSandboxes(sandbox.client, new Set([stackOwner(6)]));
    await removeRunSandbox(sandbox.client, 6);

    assert.deepEqual(sandbox.removed, [stackOwner(5), stackOwner(6)]);
  });

  it("refuses a prefix an owner name could not carry into folder names and URLs", () => {
    process.env[OWNER_PREFIX_ENV] = "dev/../";

    assert.throws(() => stackOwner(7), /POWERLOOM_OWNER_PREFIX may hold only/);
  });
});
