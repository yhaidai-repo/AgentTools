import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { ActionLoader } from "@powerloom/actions";
import { listUserActionsAction, runAction, type ActionContext } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { VaultFixture } from "../../../actions/src/loader/testing/models/VaultFixture";
import { TEST_DENO_CACHE, vaultFixture } from "../../../actions/src/loader/testing/vaultFixture";
import { NEEDS_DENO } from "../../../actions/src/testing/denoVersion";
import { builtInEffectOf } from "./builtInEffectOf";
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

const db = { select: () => ({ from: () => ({ where: async () => [{ name: "vault", removedAt: null }] }) }) } as unknown as PowerLoomDb;

describe("a vault's user action, built and run for real", { skip: NEEDS_DENO }, () => {
  let fixture: VaultFixture;
  let registry: VaultActionRegistry;
  let priorVaultsDir: string | undefined;

  before(async () => {
    fixture = await vaultFixture();
    priorVaultsDir = process.env.VAULTS_DIR;
    process.env.VAULTS_DIR = fixture.root;
    await fixture.add("skill-echo", { manifest: { reads: ["skill.list"], secrets: ["api-key"] }, files: { "main.ts": SCRIPT } });

    const builds = { cacheFolder: join(fixture.root, "builds"), denoCache: process.env.POWERLOOM_DENO_CACHE || TEST_DENO_CACHE };

    registry = new VaultActionRegistry(db, new ActionLoader({ effectOf: builtInEffectOf }, builds));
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
    assert.deepEqual(listed.value.actions.map((action) => action.name), ["skill-echo"]);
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
