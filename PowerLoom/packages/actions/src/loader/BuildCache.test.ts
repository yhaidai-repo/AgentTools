import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BuildCache } from "./BuildCache";
import { writeText } from "./testing/vaultFixture";

describe("the cache's entries", () => {
  let root: string;
  let cache: BuildCache;
  let entry: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "actions-cache-test-"));
    cache = new BuildCache(join(root, "cache"));
    entry = join(root, "cache", "tool", "build");
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  async function storeBuild(bundle: string): Promise<void> {
    const bundlePath = join(root, "bundle.js");

    await writeText(bundlePath, bundle);
    await cache.store("tool", "build", { bundlePath, inputSchema: { title: bundle } });
  }

  const find = () => cache.find("tool", "build");
  const bundle = () => readFile(join(entry, "bundle.js"), "utf8");
  const found = (title: string) => ({ ok: true, value: { bundlePath: join(entry, "bundle.js"), inputSchema: { title } } });

  it("are not there before a build", async () => {
    assert.equal(await find(), null);
  });

  it("give the stored build, and leave no staging folder", async () => {
    await storeBuild("first");

    assert.deepEqual(await find(), found("first"));
    assert.deepEqual(await readdir(join(root, "cache", "tool")), ["build"]);
  });

  it("give the stored failure", async () => {
    await cache.storeFailure("tool", "build", "It doesn't compile.");

    assert.deepEqual(await find(), { ok: false, error: "It doesn't compile." });
  });

  it("keep a finished build, with whatever else its folder holds, when it is stored again", async () => {
    await storeBuild("first");
    await writeText(join(entry, "other"), "");
    await storeBuild("second");
    await cache.storeFailure("tool", "build", "Too slow.");

    assert.equal(await bundle(), "first");
    assert.deepEqual(await find(), found("first"));
    assert.deepEqual((await readdir(entry)).sort(), ["bundle.js", "other", "schema.json"]);
  });

  it("take a build over a failure", async () => {
    await cache.storeFailure("tool", "build", "Too slow.");
    await storeBuild("first");

    assert.deepEqual(await find(), found("first"));
  });

  it("complete an unfinished entry without removing it", async () => {
    await writeText(join(entry, "bundle.js"), "half");
    await writeText(join(entry, "other"), "");

    assert.equal(await find(), null);

    await storeBuild("first");

    assert.equal(await bundle(), "first");
    assert.deepEqual((await readdir(entry)).sort(), ["bundle.js", "other", "schema.json"]);
    assert.deepEqual(await readdir(join(root, "cache", "tool")), ["build"]);
  });

  it("serve stores of the same build at once", async () => {
    await Promise.all([storeBuild("same"), storeBuild("same"), storeBuild("same")]);

    assert.deepEqual(await find(), found("same"));
    assert.deepEqual(await readdir(join(root, "cache", "tool")), ["build"]);
  });
});
