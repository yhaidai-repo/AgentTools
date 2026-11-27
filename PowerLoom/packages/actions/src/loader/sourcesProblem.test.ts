import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { sourcesProblem } from "./sourcesProblem";
import { writeText } from "./testing/vaultFixture";

describe("the sources of a bundle", () => {
  let root: string;

  before(async () => {
    root = await realpath(await mkdtemp(join(tmpdir(), "actions-sources-test-")));

    const files = ["action/main.ts", "action/unchecked.ts", "sdk/index.ts", "action-other/x.ts", "outside/secret.ts"];

    await Promise.all(files.map((path) => writeText(join(root, path), "")));
  });
  after(() => rm(root, { recursive: true, force: true }));

  async function problemOf(...sources: string[]): Promise<string | null> {
    const sourceMapPath = join(root, "out", "bundle.js.map");

    await writeText(sourceMapPath, JSON.stringify({ sources }));

    return sourcesProblem({ sourceMapPath, actionFolder: join(root, "action") }, ["main.ts"], [join(root, "sdk")]);
  }

  it("may come from the checked modules and the SDK", async () => {
    assert.equal(await problemOf("../action/main.ts", "../sdk/index.ts"), null);
  });

  const refused = ["../outside/secret.ts", "../action-other/x.ts", "../action/unchecked.ts", "../action/missing.ts", "<define:secret>"];

  for (const source of refused) {
    it(`may not name ${source}`, async () => {
      assert.match((await problemOf("../action/main.ts", source)) ?? "", /holds code that is neither a checked module of the action nor the SDK/);
    });
  }
});
