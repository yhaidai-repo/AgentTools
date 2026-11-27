import assert from "node:assert/strict";
import { chmod, mkdir, symlink } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { MAX_ACTION_FILES } from "./constants";
import type { VaultFixture } from "./testing/models/VaultFixture";
import { vaultFixture, writeText } from "./testing/vaultFixture";

// Windows and the root user read a folder whatever its mode says.
const CANNOT_LOCK = process.getuid === undefined || process.getuid() === 0 ? "needs a user that a folder's mode can keep out" : false;

// What the scan decides before any build, so these need no Deno.
describe("the scan of a vault", () => {
  let fixture: VaultFixture;

  beforeEach(async () => {
    fixture = await vaultFixture();
  });
  afterEach(() => fixture.remove());

  it("finds nothing in a vault without actions", async () => {
    assert.deepEqual(await fixture.load(), { actions: [], errors: [] });
  });

  it("passes over a folder without a manifest and over hidden entries", async () => {
    await writeText(join(fixture.vault, "actions", ".DS_Store"), "");
    await writeText(join(fixture.vault, "actions", "draft", "main.ts"), "");

    assert.deepEqual(await fixture.load(), { actions: [], errors: [] });
  });

  it("reports an entry that isn't a folder, and goes on", async () => {
    await writeText(join(fixture.vault, "actions", "readme.md"), "# Actions");
    await fixture.add("echo");

    const { errors } = await fixture.load({ denoPath: "no-such-deno" });

    assert.deepEqual(errors, [
      { name: "echo", error: `Couldn't start Deno ("no-such-deno").` },
      { name: "readme.md", error: `"actions/readme.md" isn't a folder: each action is a folder of its own.` },
    ]);
  });

  it("reports an actions folder that is a file", async () => {
    await writeText(join(fixture.vault, "actions"), "");

    const { errors } = await fixture.load();

    assert.deepEqual(errors, [{ name: "actions", error: `"actions" is a file or a link: it must be a folder of the vault.` }]);
  });

  it("doesn't follow an actions folder that is a link", async () => {
    const outside = join(fixture.root, "outside");

    await writeText(join(outside, "echo", "action.json"), "{}");
    await symlink(outside, join(fixture.vault, "actions"), "junction");

    const { errors } = await fixture.load();

    assert.deepEqual(errors.map((error) => error.name), ["actions"]);
  });

  it("reports an action it can't read, and goes on", { skip: CANNOT_LOCK }, async () => {
    const locked = await fixture.add("locked");

    await fixture.add("echo");
    await chmod(locked, 0o000);

    const { errors } = await fixture.load({ denoPath: "no-such-deno" });

    await chmod(locked, 0o700);
    assert.deepEqual(errors, [
      { name: "echo", error: `Couldn't start Deno ("no-such-deno").` },
      { name: "locked", error: "It can't be read (EACCES)." },
    ]);
  });

  it("builds nothing once the load's time is spent", async () => {
    await fixture.add("echo");

    const { errors } = await fixture.load({ loadTimeoutSeconds: 0 });

    assert.match(errors[0].error, /^The load ran out of its 0 seconds before this action was built/);
  });

  it("refuses an action folder that is a link", async () => {
    await fixture.add("echo");

    // A junction on Windows, which needs no extra rights; a symbolic link elsewhere.
    await symlink(join(fixture.vault, "actions", "echo"), join(fixture.vault, "actions", "linked"), "junction");

    const { errors } = await fixture.load({ denoPath: "no-such-deno" });

    assert.match(errors.find((error) => error.name === "linked")?.error ?? "", /folder is a link/);
  });

  it("refuses a link inside an action folder", async () => {
    const folder = await fixture.add("echo");
    const outside = join(fixture.root, "outside");

    await mkdir(outside);
    await symlink(outside, join(folder, "shared"), "junction");

    const { errors } = await fixture.load();

    assert.deepEqual(errors, [{ name: "echo", error: `"shared" is a link or a special file: an action's folder holds plain files only.` }]);
  });

  it("refuses a folder with too many files", async () => {
    const files = Object.fromEntries(Array.from({ length: MAX_ACTION_FILES }, (_, index) => [`data/${index}.json`, "{}"]));

    await fixture.add("echo", { files });

    const { errors } = await fixture.load();

    assert.match(errors[0].error, /holds at most 200 files/);
  });

  it("reports every action, in name order, when Deno can't be started", async () => {
    await fixture.add("second");
    await fixture.add("first");

    const { actions, errors } = await fixture.load({ denoPath: "no-such-deno" });

    assert.deepEqual(actions, []);
    assert.deepEqual(errors, [
      { name: "first", error: `Couldn't start Deno ("no-such-deno").` },
      { name: "second", error: `Couldn't start Deno ("no-such-deno").` },
    ]);
  });
});
