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
