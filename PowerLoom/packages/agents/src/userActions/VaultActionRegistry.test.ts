import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import type { VaultActions } from "@powerloom/actions";
import { ActionLoader } from "@powerloom/actions/loader";
import { ACTIONS, listUserActionsAction, runAction, type ActionContext } from "@powerloom/core";
import { builtInLookup } from "./builtInLookup";
import { loadedEcho, loaderOf } from "./testing/loadedEcho";
import { vaultsFolder } from "./testing/vaultsFolder";
import { VaultActionRegistry } from "./VaultActionRegistry";

let vaults: Awaited<ReturnType<typeof vaultsFolder>>;

beforeEach(async () => {
  vaults = await vaultsFolder("work");
});
afterEach(() => vaults.remove());

function listedBy(registry: VaultActionRegistry) {
  return runAction(listUserActionsAction, { userActions: registry } as unknown as ActionContext, { vault: "work" });
}

async function addManifest(name: string, changes: Record<string, unknown> = {}): Promise<void> {
  const folder = join(vaults.root, "work", "actions", name);
  const { manifest } = loadedEcho({ name, secrets: [], ...changes });

  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "action.json"), JSON.stringify(manifest));
  await writeFile(join(folder, "main.ts"), "export {};\n");
}

describe("the actions of a vault", () => {
  it("are the built-ins and the vault's loaded user actions, on one contract", async () => {
    const registry = new VaultActionRegistry(vaults.db, loaderOf({ actions: [loadedEcho({ effect: "destructive", needsPersonYes: true })] }));

    const actions = await registry.actionsFor("work");
    const echo = actions.at(-1)!;

    assert.deepEqual(actions.slice(0, -1), [...ACTIONS]);
    assert.deepEqual([echo.name, echo.description, echo.effect, echo.needsPersonYes], ["echo", "Reads a PBI and gives it back.", "destructive", true]);
    assert.deepEqual(echo.declares, { reads: ["skill.list"], writes: [], hosts: [], secrets: ["api-key"] });
    assert.equal(echo.input.safeParse({ id: 7 }).success, true);
    assert.equal(echo.input.safeParse({ id: "seven" }).success, false);
  });

  it("leave a plain write without an effect, as the built-ins do", async () => {
    const registry = new VaultActionRegistry(vaults.db, loaderOf({ actions: [loadedEcho({ effect: "write" })] }));

    const echo = (await registry.actionsFor("work")).at(-1)!;

    assert.equal("effect" in echo, false);
  });

  it("show a build error in actions_list and not as an action", async () => {
    const errors = [{ name: "broken", error: "deno check failed" }];
    const registry = new VaultActionRegistry(vaults.db, loaderOf({ errors }));

    assert.deepEqual(await listedBy(registry), { ok: true, value: { actions: [], errors } });
    assert.equal((await registry.actionsFor("work")).length, ACTIONS.length);
  });

  it("report an input that isn't an object with named fields as a build error", async () => {
    const registry = new VaultActionRegistry(vaults.db, loaderOf({ actions: [loadedEcho({}, { type: "string" })] }));

    const loaded = await registry.of("work");

    assert.ok(loaded.ok);
    assert.deepEqual(loaded.value.actions, []);
    assert.match(loaded.value.errors[0].error, /object with named fields/);
  });

  it("report an input schema zod can't read as a build error", async () => {
    const registry = new VaultActionRegistry(vaults.db, loaderOf({ actions: [loadedEcho({}, { type: "object", if: {} })] }));

    const loaded = await registry.of("work");

    assert.ok(loaded.ok);
    assert.match(loaded.value.errors[0].error, /JSON Schema can't be read/);
  });

  it("take a described input that carries an id at every load", async () => {
    const schema = { type: "object", properties: { id: { type: "number", id: "pbi-id" } } };
    const registry = new VaultActionRegistry(vaults.db, loaderOf({ actions: [loadedEcho({}, schema)] }));

    await registry.of("work");
    const again = await registry.of("work");

    assert.ok(again.ok);
    assert.deepEqual(again.value.errors, []);
  });

  it("report a load that throws as a build error of the folder", async () => {
    const logged = mock.method(console, "error", () => {});
    const registry = new VaultActionRegistry(vaults.db, { load: async () => Promise.reject(new Error("the cache can't be written")) });

    try {
      assert.deepEqual(await listedBy(registry), { ok: true, value: { actions: [], errors: [{ name: "actions", error: "Couldn't load the vault's actions: the cache can't be written" }] } });
      assert.equal(logged.mock.callCount(), 1);
    } finally {
      logged.mock.restore();
    }
  });

  it("are the built-ins alone where the vault has no mounted folder", async () => {
    const registry = new VaultActionRegistry(vaults.db, loaderOf({ actions: [loadedEcho()] }));

    assert.equal((await registry.of("elsewhere")).ok, false);
    assert.deepEqual(await registry.actionsFor("elsewhere"), [...ACTIONS]);
  });

  it("share one load between callers that ask while it runs, and load again afterwards", async () => {
    let loads = 0;
    const registry = new VaultActionRegistry(vaults.db, { load: async (): Promise<VaultActions> => (loads++, { actions: [], errors: [] }) });

    await Promise.all([registry.of("work"), registry.of("work")]);
    assert.equal(loads, 1);

    await registry.of("work");
    assert.equal(loads, 2);
  });

  it("start loading without anyone waiting", () => {
    let folder = "";
    const registry = new VaultActionRegistry(vaults.db, { load: (vaultFolder: string) => ((folder = vaultFolder), new Promise<VaultActions>(() => {})) });

    assert.equal(registry.preload("work"), undefined);
    assert.equal(folder, "");
  });
});

describe("a vault whose actions are still being built", () => {
  const ECHO = loadedEcho();
  const BROKEN = { name: "broken", error: "deno check failed" };

  // A loader that reports what it has, then waits to be told to finish.
  function heldLoader(...loads: VaultActions[]) {
    const held: (() => void)[] = [];
    const load = (_folder: string, progress: (soFar: VaultActions) => void = () => {}) => {
      const answer = loads.shift() ?? { actions: [], errors: [] };

      progress({ actions: answer.actions.slice(0, 1), errors: [] });

      return new Promise<VaultActions>((resolve) => held.push(() => resolve(answer)));
    };

    return { load, finish: () => held.shift()!() };
  }

  async function untilStarted(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  it("answers after the wait with what is done, and goes on loading", async () => {
    const loader = heldLoader({ actions: [ECHO], errors: [BROKEN] });
    const registry = new VaultActionRegistry(vaults.db, loader);
    const whole = registry.of("work");

    await untilStarted();
    const early = await registry.within("work", 20);

    loader.finish();
    const done = await whole;

    assert.ok(early.ok && done.ok);
    assert.deepEqual([early.value.actions.map((action) => action.name), early.value.errors, early.value.stillBuilding], [["echo"], [], true]);
    assert.deepEqual([done.value.errors, done.value.stillBuilding], [[BROKEN], undefined]);
  });

  it("shows the actions it hasn't reached as they loaded before", async () => {
    const loader = heldLoader({ actions: [ECHO], errors: [BROKEN] }, { actions: [], errors: [] });
    const registry = new VaultActionRegistry(vaults.db, loader);
    const first = registry.of("work");

    await untilStarted();
    loader.finish();
    await first;

    const early = await registry.within("work", 100);

    loader.finish();

    assert.ok(early.ok);
    assert.deepEqual([early.value.actions.map((action) => action.name), early.value.errors, early.value.stillBuilding], [["echo"], [BROKEN], true]);
  });

  it("answers a load that is done in time as it is", async () => {
    const registry = new VaultActionRegistry(vaults.db, loaderOf({ actions: [ECHO] }));

    const loaded = await registry.within("work", 5_000);

    assert.ok(loaded.ok);
    assert.equal(loaded.value.stillBuilding, undefined);
  });
});

// The real loader: these manifests are refused before anything is built, so no Deno is needed.
describe("a user action's name and declaration", () => {
  const realRegistry = () => new VaultActionRegistry(vaults.db, new ActionLoader(builtInLookup, { cacheFolder: join(vaults.root, "cache") }));

  it("can't be a built-in's: the loader refuses it", async () => {
    await addManifest("pbi.read");
    const registry = realRegistry();

    const actions = await registry.actionsFor("work");
    const listed = await listedBy(registry);

    assert.equal(actions.filter((action) => action.name === "pbi.read").length, 1);
    assert.equal(actions.length, ACTIONS.length);
    assert.ok(listed.ok);
    assert.match(listed.value.errors[0].error, /already the name of a built-in action/);
  });

  it("may only read built-ins that read", async () => {
    await addManifest("echo", { reads: ["vault.trashDelete", "pbi.unknown"] });

    const listed = await listedBy(realRegistry());

    assert.ok(listed.ok);
    assert.match(listed.value.errors[0].error, /"vault\.trashDelete", a destructive action/);
    assert.match(listed.value.errors[0].error, /"pbi\.unknown", which isn't a built-in action/);
  });

  it("may not name a built-in user actions can't call", async () => {
    await addManifest("echo", { reads: ["pbi.read"] });

    const listed = await listedBy(realRegistry());

    assert.ok(listed.ok);
    assert.match(listed.value.errors[0].error, /"pbi\.read" isn't callable from user actions: it is addressed by a PBI/);
  });
});
