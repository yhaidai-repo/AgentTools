import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { actionGrantKey } from "@agenttools/config";
import { ActionLoader } from "@powerloom/actions/loader";
import { declarationOf, listedUserAction, listUserActionsAction, runAction, type ActionContext } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { VaultFixture } from "../../../actions/src/loader/testing/models/VaultFixture";
import { TEST_DENO_CACHE, vaultFixture } from "../../../actions/src/loader/testing/vaultFixture";
import { NEEDS_DENO } from "../../../actions/src/testing/denoVersion";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { chatSessionTools } from "../chat/chatTools";
import { CHAT_AGENT_ID } from "../chat/models/ChatPrincipal";
import { depsOf } from "../toolset/catalog/standIns";
import { builtInLookup } from "./builtInLookup";
import { VaultActionRegistry } from "./VaultActionRegistry";

const SCRIPT = `
import { defineAction, z } from "@powerloom/action-sdk";

defineAction({
  input: z.object({ note: z.string().default("none").describe("A note to give back") }),
  async run(context, input) {
    const skills = await context.call("skill.list", {});

    return { ok: true, value: { skills, note: input.note, key: context.secret("api-key"), actor: context.actor, vault: context.vault } };
  },
});
`;

// Sets an id on a built-in its manifest declares, which the host still refuses.
const BY_ID_SCRIPT = `
import { defineAction, z } from "@powerloom/action-sdk";

defineAction({
  input: z.object({}),
  async run(context) {
    return { ok: true, value: await context.call("pbi.create", { type: "Bug", title: "Wrong total", parentId: 7 }) };
  },
});
`;

// Writes through the built-in its manifest declares.
const WRITE_SCRIPT = `
import { defineAction, z } from "@powerloom/action-sdk";

defineAction({
  input: z.object({}),
  async run(context) {
    const added = await context.call("register.add", { project: "pos", kind: "issues", title: "Wrong total", text: "Sums twice." });

    return { ok: true, value: { added, actor: context.actor } };
  },
});
`;

const db = {
  select: () => ({ from: () => ({ where: async () => [{ name: "vault", removedAt: null }] }) }),
  insert: () => ({ values: () => ({ onConflictDoUpdate: async () => {} }) }),
} as unknown as PowerLoomDb;

describe("a vault's user action, built and run for real", { skip: NEEDS_DENO }, () => {
  let fixture: VaultFixture;
  let registry: VaultActionRegistry;
  let priorVaultsDir: string | undefined;

  before(async () => {
    fixture = await vaultFixture();
    priorVaultsDir = process.env.VAULTS_DIR;
    process.env.VAULTS_DIR = fixture.root;
    await fixture.add("skill-echo", { manifest: { reads: ["skill.list"], secrets: ["api-key"] }, files: { "main.ts": SCRIPT } });
    await fixture.add("pbi-child", { manifest: { effect: "write", reads: [], writes: ["pbi.create"] }, files: { "main.ts": BY_ID_SCRIPT } });
    await fixture.add("issue-add", { manifest: { effect: "write", reads: [], writes: ["register.add"] }, files: { "main.ts": WRITE_SCRIPT } });

    const builds = { cacheFolder: join(fixture.root, "builds"), denoCache: process.env.POWERLOOM_DENO_CACHE || TEST_DENO_CACHE };

    registry = new VaultActionRegistry(db, new ActionLoader(builtInLookup, builds));
  });
  after(async () => {
    if (priorVaultsDir === undefined) {
      delete process.env.VAULTS_DIR;
    } else {
      process.env.VAULTS_DIR = priorVaultsDir;
    }

    await fixture.remove();
  });

  it("is listed with no error", async () => {
    const listed = await runAction(listUserActionsAction, { userActions: registry } as unknown as ActionContext, { vault: "vault" });

    assert.ok(listed.ok);
    assert.deepEqual(listed.value.errors, []);
    assert.deepEqual(listed.value.actions.map((action) => action.name).sort(), ["issue-add", "pbi-child", "skill-echo"]);
  });

  it("is a chat's tool once granted, and is refused an id that can point outside its vault", async () => {
    const loaded = await registry.of("vault");

    assert.ok(loaded.ok);

    const action = loaded.value.actions.find((candidate) => candidate.name === "pbi-child")!;
    const key = actionGrantKey("vault", action.name);
    const chat = AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!;
    const granted = { ...chat, capabilities: { ...chat.capabilities, integrations: { ...chat.capabilities.integrations, [key]: true }, actionGrants: { [key]: declarationOf(listedUserAction(action)) } } };
    const { tools } = chatSessionTools(depsOf({ config: { get: async () => granted } }), granted, { vault: "vault", client: "test", sessionId: "s1" }, { actor: "chat:test" } as ActionContext, loaded.value.actions);

    const result = await tools.find((tool) => tool.name === "custom_pbi-child")!.handler({});

    assert.match(result.text, /A user action can't set \\"parentId\\" on \\"pbi\.create\\"/);
    assert.equal(tools.some((tool) => tool.name === "custom_skill-echo"), false);
  });

  it("writes from an agent run through the run's PowerLoom, as the agent", async () => {
    const added: unknown[] = [];
    const powerloom = { addRegisterRecord: async (vault: string) => (added.push(vault), { ok: true, value: "KI-001" }) };
    const context = { actor: "agent:planning", run: { runId: 1 }, sessionVault: "vault", powerloom } as unknown as ActionContext;
    const action = (await registry.actionsFor("vault")).find((candidate) => candidate.name === "issue-add")!;

    const outcome = await runAction(action, context, {});

    assert.ok(outcome.ok, outcome.ok ? "" : outcome.error);
    assert.deepEqual(outcome.value, { added: { ok: true, value: { id: "KI-001" } }, actor: "agent:planning" });
    assert.deepEqual(added, ["vault"]);
  });

  it("runs with the caller's context, reads a built-in and has its secret redacted", async () => {
    const context = {
      actor: "chat:test",
      skills: { names: async () => [], summaries: async () => [] },
      secrets: { secretValue: async () => ({ ok: true, value: "s3cret-value" }), redactionValues: async () => [] },
    } as unknown as ActionContext;
    const action = (await registry.actionsFor("vault")).find((candidate) => candidate.name === "skill-echo")!;

    const outcome = await runAction(action, context, {});

    assert.ok(outcome.ok, outcome.ok ? "" : outcome.error);
    assert.deepEqual(outcome.value, { skills: { ok: true, value: [] }, note: "none", key: "[redacted]", actor: "chat:test", vault: "vault" });
  });
});
