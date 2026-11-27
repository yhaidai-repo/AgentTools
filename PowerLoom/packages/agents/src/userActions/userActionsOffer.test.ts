import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { actionGrantKey, type AgentDefinition } from "@agenttools/config";
import type { ActionCall, ActionHost, LoadedAction } from "@powerloom/actions";
import { ACTIONS, declarationOf, listedUserAction, runAction, type ActionContext, type UserAction, type VaultUserActions } from "@powerloom/core";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { chatSessionTools } from "../chat/chatTools";
import { CHAT_AGENT_ID } from "../chat/models/ChatPrincipal";
import { runToolsetOf } from "../toolset/catalog/everyTool";
import { depsOf } from "../toolset/catalog/standIns";
import { loadedEcho, loaderOf } from "./testing/loadedEcho";
import { vaultsFolder } from "./testing/vaultsFolder";
import { userActionOf } from "./userActionOf";
import { userActionsOfChat, userActionsOfRun } from "./userActionsToOffer";
import { VaultActionRegistry } from "./VaultActionRegistry";

const TOOL = "custom_user-echo";

interface Ran {
  host: ActionHost;
  call: ActionCall;
}

// A loaded action as the registry offers it, its process a stub that keeps what each call was given.
function actionOf(vault: string, changes: Partial<LoadedAction["manifest"]> = {}, ran: Ran[] = []): UserAction {
  const action = userActionOf(vault, loadedEcho({ name: "user-echo", ...changes }), (host) => ({
    run: async (_script, call) => (ran.push({ host, call }), { outcome: { ok: true, value: "echoed" }, log: "", stderr: "" }),
  }));

  assert.ok(action.ok);

  return action.value;
}

function agentOf(id: string): AgentDefinition {
  return AGENT_DEFAULTS.find((agent) => agent.id === id)!;
}

// The agent as a person's grant of the action leaves it, as the action declared itself then.
function granting(agent: AgentDefinition, vault: string, action: UserAction): AgentDefinition {
  const key = actionGrantKey(vault, action.name);

  return { ...agent, capabilities: { ...agent.capabilities, integrations: { ...agent.capabilities.integrations, [key]: true }, actionGrants: { [key]: declarationOf(listedUserAction(action)) } } };
}

// The agent as it is stored when a tool is called.
function storing(stored: () => AgentDefinition | null) {
  return { config: { get: async () => stored() } };
}

function chatOf(agent: AgentDefinition, loaded: UserAction[], vault = "work", commands: Partial<ActionContext> = {}, stored: () => AgentDefinition | null = () => agent) {
  return chatSessionTools(depsOf(storing(stored)), agent, { vault, client: "test", sessionId: "s1" }, { actor: "chat:test", ...commands } as ActionContext, loaded);
}

function loadingDeps(loaded: UserAction[], more: Record<string, unknown> = {}) {
  const ready = async () => ({ ok: true as const, value: { actions: loaded, errors: [] } });

  return depsOf({ userActions: { of: ready, within: ready, preload: () => {} }, ...more });
}

async function runToolsOf(agent: AgentDefinition, loaded: UserAction[], more: Record<string, unknown> = {}) {
  const toolset = await runToolsetOf(agent, "planning", {}, loadingDeps(loaded, { ...storing(() => agent), ...more }));

  return { toolset, tools: toolset.tools("first message") };
}

describe("a user action no agent is granted", () => {
  it("is in no chat's tools and no run's", async () => {
    const action = actionOf("demo");

    const chat = chatOf(agentOf(CHAT_AGENT_ID), [action], "demo");
    const run = await runToolsOf(agentOf("planning"), [action]);

    assert.deepEqual([...chat.tools, ...chat.offered, ...run.tools].filter((tool) => tool.name === TOOL), []);
  });

  it("is listed by a chat for its own vault only: actions_list takes no vault", async () => {
    const asked: string[] = [];
    const catalog = { within: async (vault: string) => (asked.push(vault), { ok: true, value: { actions: [], errors: [] } }) };
    const { tools } = chatSessionTools(depsOf(), agentOf(CHAT_AGENT_ID), { vault: "work", client: "test", sessionId: "s1" }, { userActions: catalog } as unknown as ActionContext);
    const list = tools.find((tool) => tool.name === "actions_list")!;

    await list.handler({ vault: "other" });

    assert.equal("vault" in list.input, false);
    assert.deepEqual(asked, ["work"]);
  });

  it("is not among the actions the tool catalogue is made of", () => {
    assert.equal(ACTIONS.some((action) => action.name === "user-echo"), false);
  });
});

describe("a granted user action in a chat", () => {
  it("is a tool of its own source, called through the action adapter as the chat", async () => {
    const ran: Ran[] = [];
    const action = actionOf("work", {}, ran);
    const { tools, offered } = chatOf(granting(agentOf(CHAT_AGENT_ID), "work", action), [action]);
    const tool = tools.find((candidate) => candidate.name === TOOL)!;

    const result = await tool.handler({ id: 7 });

    assert.deepEqual(offered.filter((offer) => offer.name === TOOL).map((offer) => [offer.source, offer.annotations]), [["Custom actions", { readOnly: true }]]);
    assert.deepEqual([result.text, result.isError ?? false], ['"echoed"', false]);
    assert.deepEqual(ran[0]!.call, { input: { id: 7 }, context: { actor: "chat:test", vault: "work", runId: null } });
  });

  it("runs one that needs a person's yes only once the chat's person gave it, and never marks it read-only", async () => {
    const ran: Ran[] = [];
    const action = actionOf("work", { needsPersonYes: true }, ran);
    const chat = granting(agentOf(CHAT_AGENT_ID), "work", action);
    const toolOf = (commands: Partial<ActionContext>) => chatOf(chat, [action], "work", commands).tools.find((candidate) => candidate.name === TOOL)!;
    const asked = toolOf({ approver: { askToRun: async () => ({ ok: true, value: undefined }) } });

    const unasked = await toolOf({}).handler({ id: 7 });
    const approved = await asked.handler({ id: 7 });

    assert.deepEqual(asked.annotations, { readOnly: false });
    assert.match(unasked.text, /needs your yes; this chat can't ask/);
    assert.deepEqual([unasked.isError, approved.isError ?? false, ran.length], [true, false, 1]);
  });

  it("stops in an open session once the grant is taken away, changed or the agent is gone", async () => {
    const ran: Ran[] = [];
    const action = actionOf("work", {}, ran);
    const chat = granting(agentOf(CHAT_AGENT_ID), "work", action);
    let stored: AgentDefinition | null = chat;
    const tool = chatOf(chat, [action], "work", {}, () => stored).tools.find((candidate) => candidate.name === TOOL)!;
    const callWith = async (next: AgentDefinition | null) => {
      stored = next;

      return (await tool.handler({ id: 7 })).isError ?? false;
    };

    const refused = [await callWith(chat), await callWith(agentOf(CHAT_AGENT_ID)), await callWith(granting(chat, "work", actionOf("work", { hosts: ["example.com"] }))), await callWith(null), await callWith(chat)];

    assert.deepEqual(refused, [false, true, true, true, false]);
    assert.equal(ran.length, 2);
  });

  it("joins the session when it loads after the session opened, each granted action once", () => {
    const first = actionOf("work");
    const late = actionOf("work", { name: "late-echo" });
    const other = actionOf("work", { name: "not-granted" });
    const chat = granting(granting(agentOf(CHAT_AGENT_ID), "work", first), "work", late);
    const session = chatOf(chat, [first]);

    const added = session.addUserActions([first, late, other]);
    const again = session.addUserActions([first, late, other]);

    assert.deepEqual(added.tools.map((tool) => tool.name), ["custom_late-echo"]);
    assert.deepEqual(added.offered.map((offer) => [offer.name, offer.source]), [["custom_late-echo", "Custom actions"]]);
    assert.deepEqual(again.tools, []);
  });

  it("is offered only in the vault it was granted for", () => {
    const action = actionOf("other");
    const { tools } = chatOf(granting(agentOf(CHAT_AGENT_ID), "work", action), [action], "other");

    assert.equal(tools.some((tool) => tool.name === TOOL), false);
  });

  it("is suspended while it declares something else than what was granted, and offered after a code-only change", () => {
    const chat = granting(agentOf(CHAT_AGENT_ID), "work", actionOf("work"));
    const offers = (changed: Partial<LoadedAction["manifest"]>) => chatOf(chat, [actionOf("work", changed)]).tools.some((tool) => tool.name === TOOL);

    assert.deepEqual([{ hosts: ["example.com"] }, { secrets: [] }, { writes: ["vault.capture"] }, { effect: "write" as const }, { needsPersonYes: true }].map(offers), [false, false, false, false, false]);
    assert.deepEqual([{}, { version: "2.0.0", description: "Rewritten.", entry: "other.ts" }].map(offers), [true, true]);
  });
});

describe("a granted user action in an agent run", () => {
  it("is a tool that runs as the run, in the task's vault, with the vault's secrets", async () => {
    const ran: Ran[] = [];
    const action = actionOf("demo", {}, ran);
    const devHub = { client: { secretValue: async () => ({ ok: true, value: { value: "s3cret" } }), redactionValues: async () => ({ ok: true, value: { values: [] } }) } };
    const { toolset, tools } = await runToolsOf(granting(agentOf("planning"), "demo", action), [action], { devHub });

    const result = await tools.find((tool) => tool.name === TOOL)!.handler({ id: 7 });

    assert.equal(result.isError ?? false, false);
    assert.deepEqual(toolset.offered.filter((offer) => offer.name === TOOL).map((offer) => offer.source), ["Custom actions"]);
    assert.deepEqual(ran[0]!.call.context, { actor: "agent", vault: "demo", runId: "1" });
    assert.deepEqual(await ran[0]!.host.secretValue("api-key"), { ok: true, value: "s3cret" });
  });

  it("is not offered when it writes or needs a person's yes, until A6", async () => {
    for (const changes of [{ effect: "write" as const }, { effect: "destructive" as const }, { needsPersonYes: true }]) {
      const action = actionOf("demo", changes);
      const { tools } = await runToolsOf(granting(agentOf("planning"), "demo", action), [action]);

      assert.equal(tools.some((tool) => tool.name === TOOL), false, JSON.stringify(changes));
    }
  });

  it("is refused without a process when a run calls one that writes or needs a person's yes", async () => {
    for (const changes of [{ effect: "write" as const }, { needsPersonYes: true }]) {
      const ran: Ran[] = [];

      const outcome = await runAction(actionOf("demo", changes, ran), { actor: "agent" } as ActionContext, { id: 7 });

      assert.equal(outcome.ok, false, JSON.stringify(changes));
      assert.match(outcome.ok ? "" : outcome.error, /agent run/);
      assert.deepEqual(ran, []);
    }
  });
});

describe("the load of a session's or a run's user actions", () => {
  function catalog(answer: VaultUserActions) {
    const asked: string[] = [];
    const registry = {
      preload: (vault: string) => asked.push(`preload ${vault}`),
      of: async (vault: string) => (asked.push(`of ${vault}`), { ok: true, value: answer }),
      within: async (vault: string, wait: number) => (asked.push(`within ${vault} ${wait}`), { ok: true, value: answer }),
    } as unknown as VaultActionRegistry;

    return { registry, asked };
  }

  const action = actionOf("work");
  const granted = granting(agentOf(CHAT_AGENT_ID), "work", action);

  it("only starts, without waiting, where the agent is granted nothing in the vault", async () => {
    const { registry, asked } = catalog({ actions: [action], errors: [] });

    const loaded = [await userActionsOfChat(registry, agentOf(CHAT_AGENT_ID), "work"), await userActionsOfRun(registry, granted, "other")];

    assert.deepEqual(loaded, [{ loaded: [], whenBuilt: null }, []]);
    assert.deepEqual(asked, ["preload work", "preload other"]);
  });

  it("is waited for where it is granted one: a chat for a short time, a run for the whole load", async () => {
    const { registry, asked } = catalog({ actions: [action], errors: [] });

    const loaded = [await userActionsOfChat(registry, granted, "work"), await userActionsOfRun(registry, granted, "work")];

    assert.deepEqual(loaded, [{ loaded: [action], whenBuilt: null }, [action]]);
    assert.deepEqual(asked, ["within work 10000", "of work"]);
  });

  it("gives a chat that opens before the build ends what is built, and the rest when it is done", async () => {
    const later = actionOf("work", { name: "late-echo" });
    const registry = {
      within: async () => ({ ok: true, value: { actions: [action], errors: [], stillBuilding: true } }),
      of: async () => ({ ok: true, value: { actions: [action, later], errors: [] } }),
    } as unknown as VaultActionRegistry;

    const opening = await userActionsOfChat(registry, granted, "work");

    assert.deepEqual(opening.loaded, [action]);
    assert.deepEqual(await opening.whenBuilt, [action, later]);
  });

  it("gives none where the host loads none or the vault can't be loaded", async () => {
    const failing = { of: async () => ({ ok: false, error: "work isn't an active vault." }) } as unknown as VaultActionRegistry;

    assert.deepEqual([await userActionsOfRun(null, granted, "work"), await userActionsOfRun(failing, granted, "work")], [[], []]);
  });
});

describe("a load of a vault's user actions", () => {
  let vaults: Awaited<ReturnType<typeof vaultsFolder>>;

  beforeEach(async () => (vaults = await vaultsFolder("work")));
  afterEach(() => vaults.remove());

  it("is recorded for the Config page with the actions and the build errors", async () => {
    const recorded: [string, VaultUserActions][] = [];
    const errors = [{ name: "broken", error: "No action.json." }];
    const registry = new VaultActionRegistry(vaults.db, loaderOf({ actions: [loadedEcho()], errors }), undefined, async (vault, loaded) => void recorded.push([vault, loaded]));

    await registry.of("work");

    assert.deepEqual(recorded.map(([vault, loaded]) => [vault, loaded.actions.map((action) => action.name), loaded.errors]), [["work", ["echo"], errors]]);
  });

  it("answers when the record can't be saved", async () => {
    const db = { select: (vaults.db as unknown as { select: unknown }).select, insert: () => { throw new Error("the database is down"); } } as unknown as typeof vaults.db;
    const registry = new VaultActionRegistry(db, loaderOf({ actions: [loadedEcho()] }));

    const loaded = await registry.of("work");

    assert.equal(loaded.ok && loaded.value.actions.length, 1);
  });
});
