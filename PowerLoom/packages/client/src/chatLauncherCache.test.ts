import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { cachedChatLauncherState, CHAT_LAUNCHER_CACHE_MS, clearChatLauncherCache } from "./chatLauncherCache";
import type { PowerLoomClient } from "./createPowerLoomClient";

function countingClient() {
  const calls = { count: 0 };
  const client = {
    GET: async () => {
      calls.count += 1;

      return { data: { label: `agent ${calls.count}`, problem: null, setUpVaults: [] } };
    },
  } as unknown as PowerLoomClient;

  return { calls, client };
}

describe("cachedChatLauncherState", () => {
  beforeEach(() => clearChatLauncherCache());

  it("asks PowerLoom once inside the time window", async () => {
    const { calls, client } = countingClient();

    await cachedChatLauncherState(client, () => 1000);
    const second = await cachedChatLauncherState(client, () => 1000 + CHAT_LAUNCHER_CACHE_MS - 1);

    assert.equal(calls.count, 1);
    assert.equal(second.label, "agent 1");
  });

  it("asks again once the window has passed", async () => {
    const { calls, client } = countingClient();

    await cachedChatLauncherState(client, () => 1000);
    const second = await cachedChatLauncherState(client, () => 1000 + CHAT_LAUNCHER_CACHE_MS);

    assert.equal(calls.count, 2);
    assert.equal(second.label, "agent 2");
  });

  it("asks again after PowerLoom was not reachable", async () => {
    let calls = 0;
    const client = {
      GET: async () => {
        calls += 1;

        return { data: calls === 1 ? undefined : { label: "agent", problem: null, setUpVaults: [] } };
      },
    } as unknown as PowerLoomClient;

    const first = await cachedChatLauncherState(client, () => 1000);
    const second = await cachedChatLauncherState(client, () => 1001);

    assert.equal(first.problem, "PowerLoom isn't reachable.");
    assert.equal(second.problem, null);
    assert.equal(calls, 2);
  });
});
