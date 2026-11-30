import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { missingLocalDependency } from "./devHubSwitchCheck";

const service = (name: string) => ({ name, note: null, localUrl: null, consumesBus: false, configurable: [] });

function client(running: string[], catalog: string[], calls: string[] = []) {
  return {
    status: async () => (calls.push("status"), { ok: true as const, value: { services: running.map((name) => ({ name, running: true })) } as never }),
    services: async () => (calls.push("services"), { ok: true as const, value: catalog.map(service) }),
  };
}

describe("missingLocalDependency", () => {
  it("says a service DevHub can run but the stack doesn't is missing, and how to start it", async () => {
    const message = await missingLocalDependency(client(["pvs-api", "redis"], ["pvs-api", "redis", "vapi"]), "vapi", "local");

    assert.equal(message, "vapi isn't in your stack, so there is no local vapi to point at: nothing was switched. Start it first with start_service vapi, then switch.");
  });

  it("is null for a service the stack runs", async () => {
    assert.equal(await missingLocalDependency(client(["pvs-api", "vapi"], ["pvs-api", "vapi"]), "vapi", "local"), null);
  });

  it("is null for a name DevHub doesn't list as a service, which DevHub itself answers for", async () => {
    assert.equal(await missingLocalDependency(client(["pvs-api"], ["pvs-api"]), "payments-gateway", "local"), null);
  });

  it("asks DevHub nothing for another target than local", async () => {
    const calls: string[] = [];

    assert.equal(await missingLocalDependency(client([], ["vapi"], calls), "vapi", "dev"), null);
    assert.deepEqual(calls, []);
  });

  it("goes on when the stack's status can't be read, leaving the answer to DevHub", async () => {
    const unreadable = { status: async () => ({ ok: false as const, message: "no answer", denied: false }), services: async () => ({ ok: true as const, value: [service("vapi")] }) };

    assert.equal(await missingLocalDependency(unreadable, "vapi", "local"), null);
  });
});
