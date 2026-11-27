import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentCapabilities, AgentDefinition } from "@agenttools/config";
import { updateAgentAction } from "../actions/updateAgentAction";
import type { ActionContext } from "../models/ActionContext";
import type { ListedUserAction } from "../models/ListedUserAction";
import { declarationOf } from "./declarationOf";
import { grantStateOf } from "./grantStateOf";
import { newGrantProblems } from "./newGrantProblems";

const KEY = "action:work/echo";
const ECHO: ListedUserAction = {
  name: "echo", version: "1.0.0", description: "Echoes.", effect: "read", needsPersonYes: false,
  declares: { reads: ["skill.list"], writes: ["vault.capture", "register.add"], hosts: ["b.example.com", "a.example.com"], secrets: ["api-key"] },
};

function declaring(changes: Partial<ListedUserAction["declares"]>, action: Partial<ListedUserAction> = {}): string {
  return declarationOf({ ...ECHO, ...action, declares: { ...ECHO.declares, ...changes } });
}

function granted(declaration: string): AgentCapabilities {
  return { webAccess: false, integrations: { [KEY]: true }, actionGrants: { [KEY]: declaration } };
}

describe("a user action's declaration", () => {
  const approved = declarationOf(ECHO);

  it("changes with hosts, secrets, writes, effect or the need of a person's yes", () => {
    const changed = [
      declaring({ hosts: ["a.example.com"] }),
      declaring({ secrets: ["api-key", "other-key"] }),
      declaring({ writes: ["vault.capture"] }),
      declaring({}, { effect: "write" }),
      declaring({}, { needsPersonYes: true }),
    ];

    assert.deepEqual(changed.map((declaration) => grantStateOf(granted(approved), KEY, declaration)), changed.map(() => "changed"));
  });

  it("stays the same with another version, description or reads, and with names reordered or listed twice", () => {
    const same = [
      declaring({}, { version: "2.0.0", description: "Rewritten." }),
      declaring({ reads: ["skill.list", "pbi.list"] }),
      declaring({ hosts: ["a.example.com", "b.example.com", "a.example.com"], writes: ["register.add", "vault.capture"] }),
    ];

    assert.deepEqual(same, [approved, approved, approved]);
  });
});

describe("an agent's grant of a user action", () => {
  it("is off without a record of the approved declaration or without the switch", () => {
    const declaration = declarationOf(ECHO);
    const without: AgentCapabilities[] = [
      { webAccess: false, integrations: {} },
      { webAccess: false, integrations: { [KEY]: true } },
      { webAccess: false, integrations: { [KEY]: false }, actionGrants: { [KEY]: declaration } },
    ];

    const states = without.map((capabilities) => grantStateOf(capabilities, KEY, declaration));

    assert.deepEqual(states, ["off", "off", "off"]);
    assert.equal(grantStateOf(granted(declaration), KEY, declaration), "granted");
  });

  it("can only be made for a loaded action of that vault, while a grant already held may stay or go", () => {
    const listings = [{ vault: "work", loadedAt: "2026-11-27T09:00:00Z", actions: [ECHO], errors: [] }];
    const choice = (key: string, on = true) => ({ key, declaration: "shown", on });

    const problems = newGrantProblems([choice(KEY), choice("action:other/echo"), choice("action:work/gone", false), choice("action:work/held")], listings, { webAccess: false, integrations: {}, actionGrants: { "action:work/held": "shown" } });

    assert.deepEqual(problems, ["action:other/echo can't be granted: it isn't a loaded action."]);
  });
});

describe("agent.update on an agent with a granted user action", () => {
  function contextHolding(agent: AgentDefinition) {
    const saved: AgentDefinition[] = [];
    const agents = { list: async () => [agent], get: async () => structuredClone(saved.at(-1) ?? agent), save: async (next: AgentDefinition) => { saved.push(next); } };

    return { saved, context: { agents, skills: { names: async () => [] } } as unknown as ActionContext };
  }

  const agent: AgentDefinition = {
    id: "my-agent", label: "Mine", description: "", enabled: true, schedule: null, origin: "user",
    model: { provider: "claude", model: "sonnet" }, limits: { maxTurns: 10, timeoutMinutes: 1 }, budgets: { perRunUsd: 1, dailyUsd: 1 },
    capabilities: granted(declarationOf(ECHO)), skills: [], options: {}, canAssign: [], handles: ["research"], waitFor: [], optionSpecs: [],
    integrationSpecs: [{ key: "readRepos", label: "Repos", description: "" }],
  };

  it("keeps the grant when it rewrites the other switches", async () => {
    const { context, saved } = contextHolding(agent);

    const outcome = await updateAgentAction.run(context, { id: "my-agent", grants: ["readRepos"] });

    assert.ok(outcome.ok);
    assert.deepEqual(saved[0]!.capabilities.integrations, { readRepos: true, [KEY]: true });
    assert.deepEqual(saved[0]!.capabilities.actionGrants, agent.capabilities.actionGrants);
  });

  it("refuses to grant one: only a person does, on the Config page", async () => {
    const { context, saved } = contextHolding({ ...agent, capabilities: { webAccess: false, integrations: {} } });

    const outcome = await updateAgentAction.run(context, { id: "my-agent", grants: [KEY] });

    assert.ok(!outcome.ok);
    assert.match(outcome.error, /Unknown grants: action:work\/echo/);
    assert.deepEqual(saved, []);
  });
});
