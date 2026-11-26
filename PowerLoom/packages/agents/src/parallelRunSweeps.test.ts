import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SandboxClient } from "@powerloom/sandbox";
import { closeOrphanedBrowser, closeRunBrowser } from "./browser/browserCleanup";
import { stopOrphanedStack } from "./devHubCleanup";
import { stackOwner } from "./devHubTools";
import { removeOrphanedSandboxes, removeRunSandbox } from "./sandbox/sandboxCleanup";

const FIRST_LIVE = stackOwner(3);
const SECOND_LIVE = stackOwner(4);
const ORPHAN = stackOwner(5);
const LIVE_OWNERS = new Set([FIRST_LIVE, SECOND_LIVE]);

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

function sandboxOf(owners: string[]) {
  const removed: string[] = [];

  const client: Pick<SandboxClient, "removeOwned" | "removeByPrefix" | "list"> = {
    removeOwned: async (owner) => {
      removed.push(owner);

      return { ok: true, value: { owners: owners.filter((candidate) => candidate === owner) } };
    },
    removeByPrefix: async () => ({ ok: true, value: { owners: [] } }),
    list: async () => ({ ok: true, value: owners.map((owner, index) => ({ id: `sb-${index}`, owner, expiresAt: "2026-11-03T00:00:00Z" })) }),
  };

  return { client, removed };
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

describe("the start sweeps with two runs in progress", () => {
  it("close, stop and remove only what the runs left behind", async () => {
    const browser = browserOf([FIRST_LIVE, SECOND_LIVE, ORPHAN]);
    const sandbox = sandboxOf([FIRST_LIVE, SECOND_LIVE, ORPHAN]);
    const orphanStack = devHubOwnedBy(ORPHAN);
    const firstStack = devHubOwnedBy(FIRST_LIVE);
    const secondStack = devHubOwnedBy(SECOND_LIVE);

    await closeOrphanedBrowser(browser.client, LIVE_OWNERS);
    await removeOrphanedSandboxes(sandbox.client, LIVE_OWNERS);
    await stopOrphanedStack(orphanStack.client, LIVE_OWNERS);
    await stopOrphanedStack(firstStack.client, LIVE_OWNERS);
    await stopOrphanedStack(secondStack.client, LIVE_OWNERS);

    assert.deepEqual(browser.closes, [ORPHAN]);
    assert.deepEqual(sandbox.removed, [ORPHAN]);
    assert.deepEqual(orphanStack.stops, [ORPHAN]);
    assert.deepEqual([...firstStack.stops, ...secondStack.stops], []);
  });
});

describe("the end of one run with another in progress", () => {
  it("closes and removes only its own browser case and sandbox", async () => {
    const browser = browserOf([FIRST_LIVE, SECOND_LIVE]);
    const sandbox = sandboxOf([FIRST_LIVE, SECOND_LIVE]);

    await closeRunBrowser(browser.client, 3);
    await removeRunSandbox(sandbox.client, 3);

    assert.deepEqual(browser.closes, [FIRST_LIVE]);
    assert.deepEqual(sandbox.removed, [FIRST_LIVE]);
  });
});
