import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mergeWithDefaults } from "./defaults";
import type { AgentDefinition } from "./models/AgentDefinition";
import { validateAgent } from "./schemas";

function agentWith(extra: Record<string, unknown> = {}): AgentDefinition {
  return {
    id: "research", label: "Research", description: "", enabled: true, schedule: null,
    model: { provider: "claude", model: "sonnet" }, limits: { maxTurns: 10, timeoutMinutes: 1 }, budgets: { perRunUsd: 1, dailyUsd: 1 },
    capabilities: { webAccess: false, integrations: {} }, skills: [], options: {}, canAssign: [], handles: [], waitFor: [], optionSpecs: [], integrationSpecs: [],
    ...extra,
  } as AgentDefinition;
}

describe("an agent's colour", () => {
  it("is optional", () => {
    const checked = validateAgent(agentWith());

    assert.ok(checked.ok);
    assert.equal(checked.value.color, undefined);
  });

  it("accepts #rrggbb in either case", () => {
    assert.ok(validateAgent(agentWith({ color: "#12ab34" })).ok);
    assert.ok(validateAgent(agentWith({ color: "#12AB34" })).ok);
  });

  it("refuses anything but #rrggbb", () => {
    const refused = ["12ab34", "#12ab3", "#12ab345", "#12ab3g", "#fff", "rgb(1,2,3)", "var(--series-1)", "red", "", null];

    refused.forEach((color) => assert.equal(validateAgent(agentWith({ color })).ok, false, String(color)));
  });

  it("names the field in the refusal", () => {
    const checked = validateAgent(agentWith({ color: "red" }));

    assert.ok(!checked.ok);
    assert.match(checked.errors[0], /^color: /);
  });

  it("is kept when a system agent is refreshed from the code, and absent when none is stored", () => {
    const defaults = agentWith();

    assert.equal(mergeWithDefaults({ color: "#12ab34" }, defaults).color, "#12ab34");
    assert.equal("color" in mergeWithDefaults({}, defaults), false);
  });
});

describe("the Coordinator tools switch", () => {
  const declared = [{ key: "coordinatorTools", label: "Coordinator tools", description: "" }];

  it("is accepted on and off once the host declares it, and refused when it does not", () => {
    const accepted = [true, false].map((coordinatorTools) => validateAgent(agentWith({ capabilities: { webAccess: false, integrations: { coordinatorTools } }, integrationSpecs: declared })));
    const undeclared = validateAgent(agentWith({ capabilities: { webAccess: false, integrations: { coordinatorTools: true } } }));

    assert.deepEqual(accepted.map((result) => result.ok), [true, true]);
    assert.equal(undeclared.ok, false);
  });
});

describe("a user action's grant", () => {
  const key = "action:work/echo";
  const capabilities = (integrations: Record<string, boolean>, actionGrants?: Record<string, string>) => agentWith({ capabilities: { webAccess: false, integrations, actionGrants } });

  it("makes its key accepted, though the host declares no integration for it, and is kept", () => {
    const checked = validateAgent(capabilities({ [key]: true }, { [key]: "declaration" }));

    assert.ok(checked.ok);
    assert.deepEqual(checked.value.capabilities.actionGrants, { [key]: "declaration" });
  });

  it("is what a user action's switch needs: one without it, or under another shape of key, is refused", () => {
    const refused = [
      capabilities({ [key]: true }),
      capabilities({ [key]: true }, { "action:work/other": "declaration" }),
      capabilities({ echo: true }, { echo: "declaration" }),
      capabilities({}, { "action:echo": "declaration" }),
    ];

    assert.deepEqual(refused.map((agent) => validateAgent(agent).ok), [false, false, false, false]);
  });

  it("stays when a system agent is refreshed from the code", () => {
    const stored = { capabilities: { webAccess: false, integrations: { [key]: true, retired: true }, actionGrants: { [key]: "declaration" } } };

    const refreshed = mergeWithDefaults(stored, agentWith());

    assert.deepEqual(refreshed.capabilities.integrations, { [key]: true });
    assert.deepEqual(refreshed.capabilities.actionGrants, { [key]: "declaration" });
  });
});

describe("the Chat agent's Other vaults for chats setting", () => {
  const vaultAccess = { "work-projects": ["personal-projects"] };

  it("is kept by validation, and its vault names must not be empty", () => {
    const checked = validateAgent(agentWith({ capabilities: { webAccess: false, integrations: {}, vaultAccess } }));
    const empty = validateAgent(agentWith({ capabilities: { webAccess: false, integrations: {}, vaultAccess: { "work-projects": [""] } } }));

    assert.ok(checked.ok);
    assert.deepEqual(checked.value.capabilities.vaultAccess, vaultAccess);
    assert.equal(empty.ok, false);
  });

  it("stays when a system agent is refreshed from the code", () => {
    const refreshed = mergeWithDefaults({ capabilities: { webAccess: false, integrations: {}, vaultAccess } }, agentWith());

    assert.deepEqual(refreshed.capabilities.vaultAccess, vaultAccess);
  });

  it("is left out where none was stored, so a chat uses its own vault only", () => {
    assert.equal(mergeWithDefaults({ capabilities: { webAccess: false, integrations: {} } }, agentWith()).capabilities.vaultAccess, undefined);
  });
});

describe("a choice option", () => {
  const screenshots = { key: "recordScreenshots", label: "Screenshots", description: "", min: 0, max: 2, default: 2, choices: [{ value: 0, label: "Off" }, { value: 2, label: "Always" }] };

  it("takes only its listed values, even inside its range", () => {
    const listed = [0, 2].map((value) => validateAgent(agentWith({ optionSpecs: [screenshots], options: { recordScreenshots: value } })));
    const unlisted = validateAgent(agentWith({ optionSpecs: [screenshots], options: { recordScreenshots: 1 } }));

    assert.deepEqual(listed.map((result) => result.ok), [true, true]);
    assert.ok(!unlisted.ok);
    assert.match(unlisted.errors[0], /must be one of 0, 2/);
  });

  it("needs at least two choices", () => {
    const single = { ...screenshots, choices: [{ value: 0, label: "Off" }] };

    assert.equal(validateAgent(agentWith({ optionSpecs: [single] })).ok, false);
  });
});
