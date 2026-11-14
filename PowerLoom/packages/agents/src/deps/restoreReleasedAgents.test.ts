import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mergeWithDefaults, type AgentDefinition } from "@agenttools/config";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { restoreReleasedAgents } from "./restoreReleasedAgents";
import { withShippedFields } from "./shippedDefaults";

function storeWith(agents: Record<string, AgentDefinition>, concurrentEdits = 0) {
  let rejected = 0;
  const store = {
    get: async (id: string) => structuredClone(agents[id]) ?? null,
    saveIfUnchanged: async (_current: AgentDefinition, next: AgentDefinition) => {
      if (rejected < concurrentEdits) {
        rejected++;

        return false;
      }

      agents[next.id] = next;

      return true;
    },
  };

  return { agents, store };
}

function shipped(id: string): AgentDefinition {
  return structuredClone(AGENT_DEFAULTS.find((agent) => agent.id === id)!);
}

function switchedOff(id: string): AgentDefinition {
  return { ...shipped(id), enabled: false, handles: [], limits: { ...shipped(id).limits, maxTurns: 7 } };
}

describe("restoreReleasedAgents", () => {
  it("gives a pilot database's planning and implementation their shipped task types and switch back, keeping its other settings", async () => {
    const { agents, store } = storeWith({ planning: switchedOff("planning"), implementation: switchedOff("implementation") });

    await restoreReleasedAgents(store, AGENT_DEFAULTS);

    assert.deepEqual([agents.planning.enabled, agents.planning.handles], [shipped("planning").enabled, shipped("planning").handles]);
    assert.deepEqual([agents.implementation.enabled, agents.implementation.handles], [shipped("implementation").enabled, shipped("implementation").handles]);
    assert.equal(agents.planning.limits.maxTurns, 7);
  });

  it("gives the planning agent its tasks and the design tasks from before, and the implementation agent the implement and fix tasks", async () => {
    const { agents, store } = storeWith({ planning: switchedOff("planning"), implementation: switchedOff("implementation") });

    await restoreReleasedAgents(store, AGENT_DEFAULTS);

    assert.deepEqual(agents.planning.handles, ["planning", "design"]);
    assert.deepEqual(agents.implementation.handles, ["implement", "fix"]);
  });

  it("ends on and with its task types after the shipped defaults are merged, also when the pilot stored an older task type", async () => {
    const shippedDefaults = await withShippedFields(AGENT_DEFAULTS);
    const { agents, store } = storeWith({ planning: { ...switchedOff("planning"), shipped: { ...shipped("planning").shipped!, handles: ["design"] } }, implementation: switchedOff("implementation") });

    await restoreReleasedAgents(store, AGENT_DEFAULTS);
    const merged = (id: string) => mergeWithDefaults(agents[id], shippedDefaults.find((agent) => agent.id === id)!);

    assert.deepEqual([merged("planning").enabled, merged("planning").handles], [true, ["planning", "design"]]);
    assert.deepEqual([merged("implementation").enabled, merged("implementation").handles], [true, ["implement", "fix"]]);
  });

  it("leaves an agent the user switched off later, which still has its task types", async () => {
    const stored = { ...shipped("planning"), enabled: false };
    const { agents, store } = storeWith({ planning: stored });

    await restoreReleasedAgents(store, AGENT_DEFAULTS);

    assert.deepEqual(agents.planning, stored);
  });

  it("runs again without changing anything", async () => {
    const { agents, store } = storeWith({ planning: switchedOff("planning") });

    await restoreReleasedAgents(store, AGENT_DEFAULTS);
    const restored = structuredClone(agents.planning);
    await restoreReleasedAgents(store, AGENT_DEFAULTS);

    assert.deepEqual(agents.planning, restored);
  });

  it("does nothing for a database without the agents", async () => {
    const { agents, store } = storeWith({});

    await restoreReleasedAgents(store, AGENT_DEFAULTS);

    assert.deepEqual(agents, {});
  });

  it("tries again after a concurrent edit", async () => {
    const { agents, store } = storeWith({ planning: switchedOff("planning") }, 1);

    await restoreReleasedAgents(store, AGENT_DEFAULTS);

    assert.equal(agents.planning.enabled, true);
  });
});
