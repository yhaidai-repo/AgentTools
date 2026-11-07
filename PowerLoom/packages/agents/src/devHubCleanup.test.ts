import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { StackPhase, StackStatus } from "@powerloom/devhub";
import { stopOrphanedChatStack, stopOrphanedStack, stopRunStack } from "./devHubCleanup";

function devHubWith(phase: StackPhase, owner: string | null) {
  const stops: string[] = [];
  const status: StackStatus = { phase, running: phase === "ready", requestedServices: [], branch: null, startedAt: null, expiresAt: null, exitCode: null, owner, services: [], output: [] };

  const client = {
    status: async () => ({ ok: true as const, value: status }),
    stop: async (name: string) => {
      stops.push(name);

      return { ok: true as const, value: { output: [] } };
    },
  };

  return { client, stops };
}

describe("stopRunStack", () => {
  it("stops the stack the run started", async () => {
    const devHub = devHubWith("ready", "powerloom-run-7");

    const note = await stopRunStack(devHub.client, 7);

    assert.deepEqual(devHub.stops, ["powerloom-run-7"]);
    assert.equal(note, "stopped the local stack of powerloom-run-7");
  });

  it("leaves another run's stack, a person's stack and an idle DevHub alone", async () => {
    const otherRun = devHubWith("ready", "powerloom-run-8");
    const person = devHubWith("ready", null);
    const idle = devHubWith("idle", null);

    await stopRunStack(otherRun.client, 7);
    await stopRunStack(person.client, 7);
    await stopRunStack(idle.client, 7);

    assert.deepEqual([...otherRun.stops, ...person.stops, ...idle.stops], []);
  });

  it("does nothing when DevHub doesn't answer", async () => {
    const client = { status: async () => ({ ok: false as const, message: "down", denied: false }), stop: async () => assert.fail("no stop without a status") };

    assert.equal(await stopRunStack(client, 7), null);
  });
});

describe("stopOrphanedStack", () => {
  it("stops any run's stack but not a person's", async () => {
    const run = devHubWith("starting", "powerloom-run-3");
    const person = devHubWith("ready", null);

    await stopOrphanedStack(run.client);
    await stopOrphanedStack(person.client);

    assert.deepEqual(run.stops, ["powerloom-run-3"]);
    assert.deepEqual(person.stops, []);
  });

  it("leaves the stack of a run the runner is running now", async () => {
    const live = devHubWith("ready", "powerloom-run-3");
    const gone = devHubWith("ready", "powerloom-run-4");
    const liveOwners = new Set(["powerloom-run-3"]);

    assert.equal(await stopOrphanedStack(live.client, liveOwners), null);
    assert.equal(await stopOrphanedStack(gone.client, liveOwners), "stopped the local stack of powerloom-run-4");
    assert.deepEqual([...live.stops, ...gone.stops], ["powerloom-run-4"]);
  });
});

describe("the MCP server's start", () => {
  it("stops a stack a chat session left behind, and leaves a run's or a person's stack alone", async () => {
    const chat = devHubWith("ready", "powerloom-chat-0b5f");
    const run = devHubWith("ready", "powerloom-run-7");
    const person = devHubWith("ready", "dev");

    const note = await stopOrphanedChatStack(chat.client);

    await stopOrphanedChatStack(run.client);
    await stopOrphanedChatStack(person.client);

    assert.equal(note, "stopped the local stack of powerloom-chat-0b5f");
    assert.deepEqual([...chat.stops, ...run.stops, ...person.stops], ["powerloom-chat-0b5f"]);
  });
});
