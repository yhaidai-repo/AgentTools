import assert from "node:assert/strict";
import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { NEEDS_DENO } from "../testing/denoVersion";
import type { ActionLoaderOptions } from "./models/ActionLoaderOptions";
import { ECHO } from "./testing/echoAction";
import type { VaultFixture } from "./testing/models/VaultFixture";
import { vaultFixture } from "./testing/vaultFixture";

const MARK = "from the cache";
const BROKEN = { "main.ts": `const id: number = "seven";\n${ECHO}` };
// Runs while it is described, longer than any limit a test gives it.
const HANGING = { "main.ts": `const end = Date.now() + 600_000;\nwhile (Date.now() < end) {}\n${ECHO}` };

describe("a failed build", { skip: NEEDS_DENO }, () => {
  let fixture: VaultFixture;

  beforeEach(async () => {
    fixture = await vaultFixture();
  });
  afterEach(() => fixture.remove());

  async function errorsOf(options: Partial<ActionLoaderOptions> = {}): Promise<string[]> {
    const { errors } = await fixture.load(options);

    return errors.map(({ name, error }) => `${name}: ${error}`);
  }

  // There is no cache folder as long as nothing was cached.
  async function cachedFailures(): Promise<string[]> {
    const cache = join(fixture.root, "cache");
    const entries = await readdir(cache, { recursive: true }).catch(() => []);

    return entries.filter((entry) => entry.endsWith("error.txt")).map((entry) => join(cache, entry));
  }

  // A marked failure shows whether a later load took it or built again.
  async function markFailure(): Promise<void> {
    const [failure, ...others] = await cachedFailures();

    assert.deepEqual(others, []);
    await writeFile(failure, MARK);
  }

  it("is given again from the cache while the folder is unchanged", async () => {
    await fixture.add("echo", { files: BROKEN });

    assert.match((await errorsOf())[0], /TS2322/);

    await markFailure();

    assert.deepEqual(await errorsOf(), [`echo: ${MARK}`]);
  });

  it("is built anew once the folder changes", async () => {
    await fixture.add("echo", { files: BROKEN });
    await errorsOf();
    await markFailure();
    await fixture.add("echo", { files: { "main.ts": ECHO } });

    assert.deepEqual(await errorsOf(), []);
  });

  it("of a command stopped at its limit is cached too", async () => {
    // Long enough for the check and the bundle, far shorter than the loop.
    const limit = { commandTimeoutSeconds: 15 };

    await fixture.add("echo", { files: HANGING });

    assert.deepEqual(await errorsOf(limit), ["echo: Deno didn't finish within 15 seconds."]);

    await markFailure();

    assert.deepEqual(await errorsOf(limit), [`echo: ${MARK}`]);
  });

  it("of a build the load had no time left for is not cached", async () => {
    await fixture.add("first", { files: HANGING });
    await fixture.add("second");

    const errors = await errorsOf({ loadTimeoutSeconds: 20 });

    assert.equal(errors.length, 2);
    errors.forEach((error) => assert.match(error, /The load ran out of its 20 seconds before this action was built/));
    assert.deepEqual(await cachedFailures(), []);

    await fixture.add("first", { files: { "main.ts": ECHO } });

    assert.deepEqual(await errorsOf(), []);
  });

  it("of a bundler that can't run is not cached", async () => {
    await fixture.add("echo");

    // No esbuild in an empty cache and no way to fetch it.
    const offline = await errorsOf({ denoCache: join(fixture.root, "empty-deno"), denoPath: await offlineDeno() });

    assert.equal(offline.length, 1);
    assert.match(offline[0], /esbuild|127\.0\.0\.1/);
    assert.deepEqual(await cachedFailures(), []);
    assert.deepEqual(await errorsOf(), []);
  });

  // Deno behind a proxy that isn't there.
  async function offlineDeno(): Promise<string> {
    const path = join(fixture.root, "offline-deno");

    await writeFile(path, `#!/bin/sh\nHTTPS_PROXY=http://127.0.0.1:9 HTTP_PROXY=http://127.0.0.1:9 NPM_CONFIG_REGISTRY=http://127.0.0.1:9 exec deno "$@"\n`, { mode: 0o755 });

    return path;
  }
});
