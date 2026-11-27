import assert from "node:assert/strict";
import { join } from "node:path";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import { ActionProcess } from "../ActionProcess";
import { CALLER, emptyHost } from "../testing/actionFixture";
import { NEEDS_DENO } from "../testing/denoVersion";
import type { LoadedAction } from "./models/LoadedAction";
import { ECHO, echoManifest } from "./testing/echoAction";
import type { VaultFixture } from "./testing/models/VaultFixture";
import { vaultFixture, writeText } from "./testing/vaultFixture";

describe("an action the loader builds", { skip: NEEDS_DENO }, () => {
  let fixture: VaultFixture;
  let loaded: LoadedAction;

  before(async () => {
    fixture = await vaultFixture();

    await fixture.add("echo");

    const { actions, errors } = await fixture.load();

    assert.deepEqual(errors, []);
    [loaded] = actions;
  });
  after(() => fixture.remove());

  it("comes with its manifest, build key and declaration", () => {
    assert.deepEqual(loaded.manifest, echoManifest("echo"));
    assert.match(loaded.buildKey, /^[0-9a-f]{64}$/);
    assert.deepEqual(loaded.script.declares, { reads: ["pbi.read"], writes: [], hosts: [], secrets: [] });
    assert.equal(loaded.script.timeoutSeconds, 30);
  });

  it("describes its input as JSON Schema", () => {
    const { properties, required } = loaded.inputSchema as { properties: Record<string, { type: string }>; required: string[] };

    assert.deepEqual(required, ["id"]);
    assert.equal(properties.id.type, "number");
    assert.equal(properties.note.type, "string");
  });

  it("runs in ActionProcess", async () => {
    const host = { ...emptyHost(), effectOf: () => "read" as const, invoke: async () => ({ ok: true as const, value: "the PBI" }) };

    const run = await new ActionProcess(host).run(loaded.script, { input: { id: 7 }, context: CALLER });

    assert.equal(run.stderr, "");
    assert.deepEqual(run.outcome, { ok: true, value: { pbi: { ok: true, value: "the PBI" }, note: "" } });
  });
});

describe("an action of several files", { skip: NEEDS_DENO }, () => {
  let fixture: VaultFixture;

  beforeEach(async () => {
    fixture = await vaultFixture();
  });
  afterEach(() => fixture.remove());

  it("may name them as a person does", async () => {
    const imports = ["my helper.ts", "naïve-ünї.ts", "50%.ts", "a#b.js", "data.json"];
    const files = {
      "main.ts": `${imports.map(importLine).join("\n")}\nconsole.log(f0, f1, f2, f3, f4);\n${ECHO}`,
      "lib/my helper.ts": "export default 1;",
      "lib/naïve-ünї.ts": "export default 2;",
      "lib/50%.ts": "export default 3;",
      "lib/a#b.js": "export default 4;",
      "lib/data.json": "{}",
    };

    await fixture.add("echo", { files });

    assert.deepEqual((await fixture.load()).errors, []);
  });

  it("is stopped when describing it doesn't end", async () => {
    // Long enough for the check and the first bundle, far shorter than the loop.
    await fixture.add("echo", { files: { "main.ts": `const end = Date.now() + 600_000;\nwhile (Date.now() < end) {}\n${ECHO}` } });

    const { errors } = await fixture.load({ commandTimeoutSeconds: 15 });

    assert.deepEqual(errors, [{ name: "echo", error: "Deno didn't finish within 15 seconds." }]);
  });

  it("is built without its own tsconfig.json, which could point outside", async () => {
    await writeText(join(fixture.root, "outside", "broken.json"), "OUTSIDE-SECRET {");
    await fixture.add("echo", { files: { "tsconfig.json": `{ "extends": "../../../outside/broken.json", "compilerOptions": { "strict": false } }` } });

    assert.deepEqual((await fixture.load()).errors, []);
  });
});

// Written as the URL a specifier is: "%" and "#" have a meaning of their own there.
function importLine(file: string, index: number): string {
  const specifier = file.replaceAll("%", "%25").replaceAll("#", "%23");

  return `import f${index} from "./lib/${specifier}"${file.endsWith(".json") ? ` with { type: "json" }` : ""};`;
}

// Each case is an action of one vault, loaded once.
const OUTSIDE_IMPORT = /imports ".*": an action imports only "@powerloom\/action-sdk" and the files of its own folder\./;
const REFUSED: Record<string, { files: Record<string, string>; reason: RegExp }> = {
  "outside-file": { files: { "main.ts": `import { secret } from "../../../outside/secret.ts";\nconsole.log(secret);` }, reason: OUTSIDE_IMPORT },
  "outside-literal": { files: { "main.ts": `console.log(await import("../../../outside/secret.ts"));` }, reason: OUTSIDE_IMPORT },
  "outside-json": { files: { "main.ts": `import s from "../../../outside/secret.json" with { type: "json" };\nconsole.log(s);` }, reason: OUTSIDE_IMPORT },
  "outside-nested": {
    files: { "main.ts": `import "./lib/helper.ts";`, "lib/helper.ts": `export * from "../../../../outside/secret.ts";` },
    reason: /lib\/helper\.ts imports/,
  },
  "outside-types": { files: { "main.ts": `/// <reference types="../../../outside/secret.ts" />\n${ECHO}` }, reason: OUTSIDE_IMPORT },
  "outside-ts-types": {
    files: { "main.ts": `// @ts-types="../../../outside/secret.ts"\nimport "./helper.js";\n${ECHO}`, "helper.js": "" },
    reason: OUTSIDE_IMPORT,
  },
  "outside-js-types": {
    files: { "main.ts": `import "./helper.js";\n${ECHO}`, "helper.js": `/// <reference types="../../../outside/secret.ts" />\nexport const a = 1;` },
    reason: OUTSIDE_IMPORT,
  },
  "outside-reference": { files: { "main.ts": `/// <reference path="../../../outside/secret.json" />\n${ECHO}` }, reason: OUTSIDE_IMPORT },
  "remote-import": { files: { "main.ts": `import x from "https://deno.land/std@0.224.0/version.ts";\nconsole.log(x);` }, reason: OUTSIDE_IMPORT },
  "jsr-import": { files: { "main.ts": `import x from "jsr:@std/path";\nconsole.log(x);` }, reason: OUTSIDE_IMPORT },
  "zod-import": { files: { "main.ts": `import { z } from "zod";\nconsole.log(z);` }, reason: OUTSIDE_IMPORT },
  "node-import": { files: { "main.ts": `import fs from "node:fs";\nconsole.log(fs);` }, reason: OUTSIDE_IMPORT },
  "own-config": {
    files: { "main.ts": `import x from "shared";\nconsole.log(x);`, "deno.json": `{ "imports": { "shared": "../../../outside/secret.ts" } }` },
    reason: OUTSIDE_IMPORT,
  },
  "computed-import": {
    files: { "main.ts": "const name = Deno.args[0];\nconsole.log(await import(`../../../outside/${name}.ts`));" },
    reason: /^main\.ts line 2 calls "import\(\)"/,
  },
  "require-call": {
    files: { "main.ts": "declare const require: (path: string) => unknown;\nconsole.log(require(`../../../outside/${Deno.args[0]}.cjs`));" },
    reason: /^main\.ts line 1 uses "require"/,
  },
  "eval-call": { files: { "main.ts": `eval("1");\n${ECHO}` }, reason: /^main\.ts line 1 uses "eval"/ },
  "type-error": { files: { "main.ts": `const id: number = "seven";\n${ECHO}` }, reason: /TS2322[\s\S]*at main\.ts:1:7/ },
  "syntax-error": { files: { "main.ts": `defineAction({` }, reason: /main\.ts/ },
  "no-define": { files: { "main.ts": `console.log("nothing to describe");` }, reason: /didn't describe its input/ },
  "reads-at-start": { files: { "main.ts": `await Deno.readTextFile("/etc/hostname");\n${ECHO}` }, reason: /NotCapable|Requires read access/ },
  "extends-require": {
    files: { "main.ts": "declare const require: any;\nclass C extends require(`../../../outside/${Deno.args[0]}.cjs`) {}\nconsole.log(C);" },
    reason: /^main\.ts line 1 uses "require"/,
  },
  "builtin-module": {
    files: { "main.ts": `import "./helper.js";\n${ECHO}`, "helper.js": `process.getBuiltinModule("node:fs");` },
    reason: /^helper\.js line 1 uses "process"/,
  },
  "built-code": { files: { "main.ts": `console.log((() => {}).constructor("return 1")());\n${ECHO}` }, reason: /^main\.ts line 1 reads "\.constructor"/ },
  "upper-case": { files: { "lib/Helper.TS": "export const a = 1;" }, reason: /^"lib\/Helper\.TS": a code file's extension is written in lower case/ },
  "huge-schema": {
    files: { "main.ts": ECHO.replace(`"The PBI's number"`, `"d".repeat(70_000)`) },
    reason: /^The input's JSON Schema is larger than 65536 bytes/,
  },
};

describe("an action the loader can't build", { skip: NEEDS_DENO }, () => {
  let fixture: VaultFixture;
  let built: string[];
  let errors: Map<string, string>;

  before(async () => {
    fixture = await vaultFixture();

    await writeText(join(fixture.root, "outside", "secret.ts"), `export const secret = "OUTSIDE-SECRET";`);
    await writeText(join(fixture.root, "outside", "secret.json"), `{ "secret": "OUTSIDE-SECRET" }`);
    await Promise.all(Object.entries(REFUSED).map(([name, { files }]) => fixture.add(name, { files })));
    await fixture.add("echo");

    const vault = await fixture.load();

    built = vault.actions.map((action) => action.manifest.name);
    errors = new Map(vault.errors.map(({ name, error }) => [name, error]));
  });
  after(() => fixture.remove());

  for (const [name, { reason }] of Object.entries(REFUSED)) {
    it(`is refused with its reason: ${name}`, () => {
      assert.match(errors.get(name) ?? "", reason);
      assert.doesNotMatch(errors.get(name) ?? "", /OUTSIDE-SECRET|actions-loader-test-.*action\/|powerloom-action-/);
    });
  }

  it("doesn't stop the others", () => {
    assert.deepEqual(built, ["echo"]);
  });
});
