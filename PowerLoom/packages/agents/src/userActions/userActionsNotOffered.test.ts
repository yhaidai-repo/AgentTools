import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { ACTIONS, type ActionContext } from "@powerloom/core";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { chatSessionTools } from "../chat/chatTools";
import { CHAT_AGENT_ID } from "../chat/models/ChatPrincipal";
import { runToolsetOf } from "../toolset/catalog/everyTool";
import { depsOf } from "../toolset/catalog/standIns";
import { loadedEcho, loaderOf } from "./testing/loadedEcho";
import { vaultsFolder } from "./testing/vaultsFolder";
import { VaultActionRegistry } from "./VaultActionRegistry";

const NAME = "userEcho";

describe("a vault's user actions, until a person can grant them", () => {
  let vaults: Awaited<ReturnType<typeof vaultsFolder>>;
  let userActions: VaultActionRegistry;

  beforeEach(async () => {
    vaults = await vaultsFolder("work");
    userActions = new VaultActionRegistry(vaults.db, loaderOf({ actions: [loadedEcho({ name: NAME })] }));
    assert.ok((await userActions.actionsFor("work")).some((action) => action.name === NAME));
  });
  afterEach(() => vaults.remove());

  it("are not in a chat's tools", () => {
    const chat = AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!;

    const { tools, offered } = chatSessionTools(depsOf({ userActions }), chat, { vault: "work", client: "test", sessionId: "s1" }, {} as ActionContext);

    assert.ok(tools.some((tool) => tool.name === "actions_list"));
    assert.deepEqual([...tools, ...offered].filter((tool) => tool.name === NAME), []);
  });

  it("are not in an agent run's tools", async () => {
    const planning = AGENT_DEFAULTS.find((agent) => agent.id === "planning")!;

    const toolset = await runToolsetOf(planning, "planning", {}, depsOf({ userActions }));

    assert.deepEqual(toolset.tools("first message").filter((tool) => tool.name === NAME), []);
  });

  it("are listed by a chat for its own vault only: actions_list takes no vault", async () => {
    const chat = AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!;
    const asked: string[] = [];
    const catalog = { within: async (vault: string) => (asked.push(vault), { ok: true, value: { actions: [], errors: [] } }) };
    const { tools } = chatSessionTools(depsOf(), chat, { vault: "work", client: "test", sessionId: "s1" }, { userActions: catalog } as unknown as ActionContext);
    const list = tools.find((tool) => tool.name === "actions_list")!;

    await list.handler({ vault: "other" });

    assert.equal("vault" in list.input, false);
    assert.deepEqual(asked, ["work"]);
  });

  it("are not among the actions the tool catalogue is made of", () => {
    assert.equal(ACTIONS.some((action) => action.name === NAME), false);
  });
});
