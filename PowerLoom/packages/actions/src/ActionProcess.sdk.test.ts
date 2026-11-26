import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, describe, it } from "node:test";
import { promisify } from "node:util";
import { ActionProcess } from "./ActionProcess";
import { actionFixture, CALLER, emptyHost, nothingDeclared } from "./testing/actionFixture";
import { NEEDS_DENO } from "./testing/denoVersion";
import type { ActionFixture } from "./testing/models/ActionFixture";

const run = promisify(execFile);
const SDK = pathToFileURL(createRequire(import.meta.url).resolve("@powerloom/action-sdk")).href;

const ACTION = `
import { defineAction, z } from "@powerloom/action-sdk";

console.log("loaded");

defineAction({
  input: z.object({ id: z.number(), padding: z.number().default(0) }),
  async run(context, input) {
    console.log("calling for", context.actor);
    const [pbi, refused] = await Promise.all([context.call("pbi.read", { id: input.id }), context.call("pbi.delete", { id: input.id })]);

    return { ok: true, value: { pbi, refused, key: context.secret("api-key"), padding: "x".repeat(input.padding) } };
  },
});
`;

describe("an action written with the SDK", { skip: NEEDS_DENO }, () => {
  let fixture: ActionFixture;
  let folder: string;
  let bundle: string;

  before(async () => {
    fixture = await actionFixture();
    folder = join(fixture.root, "action");
    bundle = join(fixture.root, "bundle.js");

    await mkdir(folder);
    await writeFile(join(folder, "main.ts"), ACTION);
    await writeFile(join(folder, "deno.json"), JSON.stringify({ imports: { "@powerloom/action-sdk": SDK }, nodeModulesDir: "manual" }));
    await run("deno", ["check", "--config", "deno.json", "main.ts"], { cwd: folder });
    await run("deno", ["bundle", "--config", "deno.json", "--output", bundle, "main.ts"], { cwd: folder });
  });
  after(() => fixture.remove());

  it("runs as one bundled file", async () => {
    const actions = new ActionProcess(
      {
        ...emptyHost(),
        effectOf: (name) => (name === "pbi.read" ? "read" : "destructive"),
        invoke: async (name, input) => ({ ok: true, value: { name, input } }),
        secretValue: async () => ({ ok: true, value: "secret-value" }),
      },
      { tempRoot: dirname(bundle) },
    );
    const script = { bundlePath: bundle, declares: { ...nothingDeclared(), reads: ["pbi.read"], secrets: ["api-key"] }, timeoutSeconds: 30 };

    const finished = await actions.run(script, { input: { id: 7, padding: 500_000 }, context: CALLER });

    assert.equal(finished.stderr, "");
    assert.equal(finished.log, "loaded\ncalling for agent:tester");
    assert.ok(finished.outcome.ok);

    const { padding, ...value } = finished.outcome.value as { padding: string };

    assert.equal(padding.length, 500_000);
    assert.deepEqual(value, {
      pbi: { ok: true, value: { name: "pbi.read", input: { id: 7 } } },
      refused: { ok: false, error: `The manifest doesn't allow "pbi.delete": a destructive action must be listed under "writes".` },
      key: "[redacted]",
    });
  });

  it("describes its input", async () => {
    const { stdout } = await run("deno", ["run", "--no-prompt", "--no-remote", "--no-config", bundle, "--describe"]);

    const described = JSON.parse(stdout.trim().split("\n").at(-1) ?? "");

    assert.deepEqual(described.input.required, ["id"]);
    assert.equal(described.input.properties.id.type, "number");
  });
});
