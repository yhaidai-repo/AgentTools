import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { NEEDS_DENO } from "../testing/denoVersion";
import { bundleProblem } from "./bundleProblem";
import { DenoTool } from "./DenoTool";
import { ECHO } from "./testing/echoAction";
import { TEST_DENO_CACHE, writeText } from "./testing/vaultFixture";
import { trustedSdk } from "./trustedSdk";
import { writeWorkspace } from "./writeWorkspace";

// What the earlier checks would refuse, handed straight to the bundler: the sources check has to catch it by itself.
const INLINING: Record<string, string> = {
  "a template import": "console.log(await import(`../outside/${Deno.args[0]}.ts`));",
  "a ternary import": `console.log(await import(Deno.args[0] ? "../outside/secret.ts" : "./main.ts"));`,
  "a joined import": `console.log(await import("../outside/" + Deno.args[0] + ".json"));`,
  "a require": "console.log(require(`../outside/${Deno.args[0]}.cjs`));",
};

describe("what deno bundle inlines", { skip: NEEDS_DENO }, () => {
  const deno = new DenoTool("deno", TEST_DENO_CACHE, 60);
  let root: string;

  before(async () => {
    root = await mkdtemp(join(tmpdir(), "actions-bundle-test-"));
  });
  after(() => rm(root, { recursive: true, force: true }));

  // The workspace is made inside its own folder, so `../outside/` of the action is a folder beside the action.
  async function problemOf(code: string): Promise<string | null> {
    const folder = await mkdtemp(join(root, "build-"));
    const sdk = await trustedSdk();
    const files = [
      { path: "main.ts", content: Buffer.from(code) },
      { path: "unchecked.ts", content: Buffer.from("export const unchecked = 1;") },
    ];
    const workspace = await writeWorkspace(folder, files, "main.ts", sdk);

    await writeText(join(folder, "outside", "secret.ts"), `export const secret = "OUTSIDE-SECRET";`);
    await writeText(join(folder, "outside", "secret.json"), `{ "secret": "OUTSIDE-SECRET" }`);
    await writeText(join(folder, "outside", "secret.cjs"), `module.exports = "OUTSIDE-SECRET";`);

    return (await bundleProblem(deno, workspace, sdk, ["main.ts"]))?.error ?? null;
  }

  it("is refused for a file of the folder that no check read", async () => {
    const code = `console.log(await import(Deno.args[0] ? "./unchecked.ts" : "./main.ts"));`;

    assert.match((await problemOf(code)) ?? "", /neither a checked module of the action nor the SDK: "unchecked\.ts"/);
  });

  it("passes when it is the action and the SDK", async () => {
    assert.equal(await problemOf(ECHO), null);
  });

  for (const [form, code] of Object.entries(INLINING)) {
    it(`is refused for an outside file taken in by ${form}`, async () => {
      assert.match((await problemOf(code)) ?? "", /neither a checked module of the action nor the SDK: "\.\.\/outside\/secret\./);
    });
  }
});
