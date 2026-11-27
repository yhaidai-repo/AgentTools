import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mergeWithDefaults, refreshSystemAgent, refreshUserAgents } from "./defaults";
import type { AgentDefinition } from "./models/AgentDefinition";

const specs = [
  { key: "readRepos", label: "Repos", description: "" },
  { key: "readGoogleDrive", label: "Google Drive", description: "" },
];

const CODE_OWNED = { label: "Agent", description: "", skills: [], canAssign: [], handles: [], waitFor: [] };

function agent(id: string, origin: "builtin" | "user", integrations: Record<string, boolean>, integrationSpecs = specs): AgentDefinition {
  return { id, origin, capabilities: { webAccess: false, integrations }, integrationSpecs } as unknown as AgentDefinition;
}

describe("refreshUserAgents", () => {
  it("gives an agent made in the UI the current switches: a new one off, the ones it had kept, a gone one dropped", () => {
    const old = agent("my-agent", "user", { readRepos: true, retired: true }, [{ key: "readRepos", label: "Repos", description: "" }]);

    const [refreshed] = refreshUserAgents([old, agent("research", "builtin", {})], [agent("research", "builtin", {})]);

    assert.deepEqual(refreshed.integrationSpecs, specs);
    assert.deepEqual(refreshed.capabilities.integrations, { readRepos: true, readGoogleDrive: false });
  });

  it("keeps an agent's granted user actions, which no spec declares", () => {
    const held = agent("my-agent", "user", { readRepos: true, "action:work/echo": true });
    held.capabilities.actionGrants = { "action:work/echo": "declaration" };

    const [refreshed] = refreshUserAgents([held], [agent("research", "builtin", {})]);

    assert.deepEqual(refreshed.capabilities.integrations, { readRepos: true, readGoogleDrive: false, "action:work/echo": true });
    assert.deepEqual(refreshed.capabilities.actionGrants, { "action:work/echo": "declaration" });
  });

  it("leaves the built-in agents to their own defaults", () => {
    assert.deepEqual(refreshUserAgents([agent("research", "builtin", {})], [agent("research", "builtin", {})]), []);
  });
});

describe("a switch merged into another", () => {
  const merged = [{ key: "sqlLocalAdmin", label: "Local SQL", description: "" }];

  function defaultsOf(): AgentDefinition {
    return { ...agent("research", "builtin", { sqlLocalAdmin: false }, merged), ...CODE_OWNED, options: {}, optionSpecs: [], model: {}, limits: {}, budgets: {} } as unknown as AgentDefinition;
  }

  it("turns the new switch on for a stored system agent that had sqlSnapshot on, and drops the old key", () => {
    const stored = { capabilities: { webAccess: false, integrations: { sqlSnapshot: true } } };

    const refreshed = mergeWithDefaults(stored, defaultsOf());

    assert.deepEqual(refreshed.capabilities.integrations, { sqlLocalAdmin: true });
  });

  it("leaves the new switch as stored when the old one was off or absent, and keeps it on when it was on", () => {
    const off = mergeWithDefaults({ capabilities: { webAccess: false, integrations: { sqlSnapshot: false } } }, defaultsOf());
    const none = mergeWithDefaults({}, defaultsOf());
    const on = mergeWithDefaults({ capabilities: { webAccess: false, integrations: { sqlLocalAdmin: true, sqlSnapshot: false } } }, defaultsOf());

    assert.deepEqual([off.capabilities.integrations, none.capabilities.integrations, on.capabilities.integrations], [{ sqlLocalAdmin: false }, { sqlLocalAdmin: false }, { sqlLocalAdmin: true }]);
  });

  it("copes with an agent made in the UI whose stored config has no integrations at all", () => {
    const bare = { id: "my-agent", origin: "user", capabilities: { webAccess: false }, integrationSpecs: [] } as unknown as AgentDefinition;

    const [refreshed] = refreshUserAgents([bare], [{ ...agent("research", "builtin", {}, merged) }]);

    assert.deepEqual(refreshed.capabilities.integrations, { sqlLocalAdmin: false });
  });

  it("does the same for an agent made in the UI", () => {
    const old = agent("my-agent", "user", { sqlSnapshot: true }, [{ key: "sqlSnapshot", label: "SQL snapshots", description: "" }]);

    const [refreshed] = refreshUserAgents([old], [{ ...agent("research", "builtin", {}, merged) }]);

    assert.deepEqual(refreshed.capabilities.integrations, { sqlLocalAdmin: true });
  });
});

describe("owned switches", () => {
  const owned = [
    ...specs,
    { key: "writeDesign", label: "Write designs", description: "", owner: "design" },
    { key: "writeRefinement", label: "Write refinements", description: "", owner: "refinement" },
  ];

  function defaultsOf(id: string, integrations: Record<string, boolean>): AgentDefinition {
    return { ...agent(id, "builtin", integrations, owned), ...CODE_OWNED, options: {}, optionSpecs: [], model: {}, limits: {}, budgets: {} } as unknown as AgentDefinition;
  }

  it("keeps an owned switch on for its owner and offers it to nobody else", () => {
    const design = mergeWithDefaults({}, defaultsOf("design", { readRepos: true, writeDesign: false }));

    assert.deepEqual(design.integrationSpecs.map((spec) => spec.key), ["readRepos", "readGoogleDrive", "writeDesign"]);
    assert.equal(design.capabilities.integrations.writeDesign, true);
  });

  it("ignores an owned key a stored config carries on the wrong agent", () => {
    const stored = { capabilities: { webAccess: false, integrations: { writeDesign: true, readRepos: true } } };

    const chat = mergeWithDefaults(stored, defaultsOf("chat", { readRepos: false }));

    assert.deepEqual(chat.integrationSpecs.map((spec) => spec.key), ["readRepos", "readGoogleDrive"]);
    assert.deepEqual(chat.capabilities.integrations, { readRepos: true });
  });

  it("never copies an owned switch to an agent made in the UI", () => {
    const made = agent("my-agent", "user", { readRepos: true, writeDesign: true }, specs);

    const [refreshed] = refreshUserAgents([made], [defaultsOf("design", {})]);

    assert.deepEqual(refreshed.integrationSpecs.map((spec) => spec.key), ["readRepos", "readGoogleDrive"]);
    assert.deepEqual(refreshed.capabilities.integrations, { readRepos: true, readGoogleDrive: false });
  });
});

describe("a chosen colour", () => {
  function defaultsOf(): AgentDefinition {
    return { ...agent("research", "builtin", {}), ...CODE_OWNED, options: {}, optionSpecs: [], model: {}, limits: {}, budgets: {} } as unknown as AgentDefinition;
  }

  it("survives a refresh of the system agent from the code", () => {
    const refreshed = refreshSystemAgent({ color: "#12ab34" }, defaultsOf(), new Set()).agent;

    assert.equal(refreshed.color, "#12ab34");
  });

  it("stays unset when none was chosen", () => {
    assert.equal(mergeWithDefaults({}, defaultsOf()).color, undefined);
  });
});

// Coordinator tools (stage 3a): a switch every agent shares, with no owner; it gives execution_budget only when on.
describe("the shared Coordinator tools switch", () => {
  const withCoordinator = [...specs, { key: "coordinatorTools", label: "Coordinator tools", description: "" }];

  function coordinatorDefaults(integrations: Record<string, boolean>): AgentDefinition {
    return { ...agent("research", "builtin", integrations, withCoordinator), ...CODE_OWNED, options: {}, optionSpecs: [], model: {}, limits: {}, budgets: {} } as unknown as AgentDefinition;
  }

  it("reaches an older agent made in the UI switched off, and keeps the value an agent made in the UI saved", () => {
    const older = agent("older-agent", "user", { readRepos: true });
    const savedOn = agent("granted-agent", "user", { coordinatorTools: true }, withCoordinator);
    const savedOff = agent("plain-agent", "user", { coordinatorTools: false }, withCoordinator);

    const refreshed = refreshUserAgents([older, savedOn, savedOff], [coordinatorDefaults({ readRepos: true })]);

    assert.deepEqual(refreshed.map((each) => each.capabilities.integrations.coordinatorTools), [false, true, false]);
    assert.deepEqual(refreshed[0]!.integrationSpecs, withCoordinator);
  });

  it("is not on for a system agent the code leaves it off for, and keeps what the stored copy saved", () => {
    const stored: Record<string, boolean>[] = [{}, { coordinatorTools: true }, { coordinatorTools: false }];

    const merged = stored.map((integrations) => mergeWithDefaults({ capabilities: { webAccess: false, integrations } }, coordinatorDefaults({ readRepos: true })));

    assert.deepEqual(merged.map((each) => each.capabilities.integrations.coordinatorTools), [undefined, true, false]);
  });
});
