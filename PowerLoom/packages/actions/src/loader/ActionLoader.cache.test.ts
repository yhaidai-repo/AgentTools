import assert from "node:assert/strict";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { NEEDS_DENO } from "../testing/denoVersion";
import type { LoadedAction } from "./models/LoadedAction";
import { builtIns } from "./testing/builtIns";
import { ECHO } from "./testing/echoAction";
import type { VaultFixture } from "./testing/models/VaultFixture";
import { vaultFixture } from "./testing/vaultFixture";

const MARK = "// from the cache";

describe("the build cache", { skip: NEEDS_DENO }, () => {
  let fixture: VaultFixture;
  let first: LoadedAction;

  beforeEach(async () => {
    fixture = await vaultFixture();

    await fixture.add("echo");

    first = await loadedEcho();
    // A marked bundle shows whether a later load took it or built a new one.
    await writeFile(first.script.bundlePath, MARK);
  });
  afterEach(() => fixture.remove());

  async function loadedEcho(): Promise<LoadedAction> {
    const { actions, errors } = await fixture.load();

    assert.deepEqual(errors, []);

    return actions[0];
  }

  const bundleOf = (action: LoadedAction) => readFile(action.script.bundlePath, "utf8");

  it("gives an unchanged action its built bundle again", async () => {
    const second = await loadedEcho();

    assert.deepEqual(second, first);
    assert.equal(await bundleOf(second), MARK);
  });

  it("builds a changed script anew", async () => {
    await fixture.add("echo", { files: { "main.ts": ECHO.replaceAll("note", "title") } });

    const second = await loadedEcho();

    assert.notEqual(second.buildKey, first.buildKey);
    assert.notEqual(second.script.bundlePath, first.script.bundlePath);
    assert.ok(Object.hasOwn(second.inputSchema.properties as object, "title"));
  });

  it("builds anew when only the manifest or an added file changes", async () => {
    await fixture.add("echo", { manifest: { version: "1.0.1" } });

    const versioned = await loadedEcho();

    await fixture.add("echo", { manifest: { version: "1.0.1" }, files: { "notes.md": "Notes" } });

    const noted = await loadedEcho();

    assert.equal(new Set([first.buildKey, versioned.buildKey, noted.buildKey]).size, 3);
    assert.notEqual(await bundleOf(noted), MARK);
  });

  it("builds an incomplete entry anew", async () => {
    await rm(join(dirname(first.script.bundlePath), "schema.json"));

    const second = await loadedEcho();

    assert.equal(second.script.bundlePath, first.script.bundlePath);
    assert.notEqual(await bundleOf(second), MARK);
    assert.deepEqual(second.inputSchema, first.inputSchema);
  });

  it("leaves only finished entries", async () => {
    const entries = await readdir(dirname(dirname(first.script.bundlePath)));

    assert.deepEqual(entries, [first.buildKey]);
  });

  it("checks the manifest again against today's built-ins", async () => {
    const lookup = builtIns({ echo: "read" });

    const { actions, errors } = await fixture.loader({}, lookup).load(fixture.vault);

    assert.deepEqual(actions, []);
    assert.deepEqual(errors, [{ name: "echo", error: `"echo" is already the name of a built-in action.` }]);
  });

  it("serves two loads of the same new build at once", async () => {
    await fixture.add("echo", { manifest: { version: "2.0.0" } });

    const [one, other] = await Promise.all([loadedEcho(), loadedEcho()]);

    assert.deepEqual(one, other);
    assert.ok((await bundleOf(one)).length > 1000);
  });
});
