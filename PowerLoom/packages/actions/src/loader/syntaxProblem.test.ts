import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { syntaxProblem } from "./syntaxProblem";

const problemOf = (code: string, path = "main.ts") => syntaxProblem([{ path, content: Buffer.from(code) }]);

const REFUSED: [string, RegExp][] = [
  [`await import("./other.ts");`, /calls "import\(\)"/],
  ["await import(`../../outside/${Deno.args[0]}.ts`);", /calls "import\(\)"/],
  [`await import("../../outside/" + name + ".json");`, /calls "import\(\)"/],
  [`await import(flag ? "../a.ts" : "./b.ts");`, /calls "import\(\)"/],
  [`console.log(import.meta.url);`, /uses "import\.meta"/],
  [`const secret = require("../secret.cjs");`, /uses "require"/],
  ["const secret = require(`../../outside/${name}.cjs`);", /uses "require"/],
  [`const load = require; load("./a.ts");`, /uses "require"/],
  [`declare const require: (path: string) => unknown;`, /uses "require"/],
  [`const holder = { require };`, /uses "require"/],
  [`import secret = require("./secret.ts");`, /uses "require"/],
  [`(globalThis as any).require("./a.ts");`, /uses "globalThis" as a value/],
  [`globalThis.require("./a.ts");`, /uses "require"/],
  [`eval("1 + 1");`, /uses "eval"/],
  [`const run = eval; run("1");`, /uses "eval"/],
  [`self["eval"]("1");`, /uses "eval"/],
  [`new Function("return 1")();`, /uses "Function"/],
  [`Function("return 1")();`, /uses "Function"/],
  [`globalThis["Function"]("return 1");`, /uses "Function"/],
  [`globalThis.globalThis.eval("1");`, /uses "eval"/],
  [`new Worker("./worker.ts", { type: "module" });`, /uses "Worker"/],
  [`new Deno.Command("sh");`, /uses "Deno\.Command"/],
  [`Deno["dlopen"]("lib.so", {});`, /uses "Deno\.dlopen"/],
  [`globalThis.Deno.run({ cmd: ["sh"] });`, /uses "Deno\.run"/],
  [`const system = Deno; new system.Command("sh");`, /uses "Deno" as a value/],
  [`const { Command } = Deno;`, /uses "Deno" as a value/],
  [`Deno[name]("sh");`, /uses "Deno" as a value/],
  [`const scope = globalThis;`, /uses "globalThis" as a value/],
  [`import { secret } from "../outside/secret.ts";`, /imports "\.\.\/outside\/secret\.ts"/],
  [`import secret from "./%2e%2e/secret.json" with { type: "json" };`, /imports "\.\/%2e%2e\/secret\.json"/],
  [`export * from "../outside/secret.ts";`, /imports "\.\.\/outside\/secret\.ts"/],
  [`export { secret } from "zod";`, /imports "zod"/],
  [`import "node:fs";`, /imports "node:fs"/],
  [`import x from "npm:left-pad";`, /imports "npm:left-pad"/],
  [`import x from "https://deno.land/std/version.ts";`, /imports "https:/],
  [`import x from "/etc/secret.ts";`, /imports "\/etc\/secret\.ts"/],
  [`import x from "./secret";`, /imports "\.\/secret"/],
  [`import x from "./secret.ts?raw";`, /imports "\.\/secret\.ts\?raw"/],
  [`import x from "./secret.txt";`, /imports "\.\/secret\.txt"/],
  [`import x from "@powerloom/action-sdk/protocol";`, /imports "@powerloom\/action-sdk\/protocol"/],
  [`import type { Secret } from "../secret.ts";`, /imports "\.\.\/secret\.ts"/],
  [`let secret: typeof import("../secret.ts");`, /imports "\.\.\/secret\.ts"/],
  [`global.eval("1");`, /uses "eval"/],
  [`const scope = global;`, /uses "global" as a value/],
  [`process.getBuiltinModule("node:fs");`, /uses "process"/],
  [`const { env } = process;`, /uses "process"/],
  [`globalThis.process.getBuiltinModule("node:fs");`, /uses "process"/],
  [`const holder = { process };`, /uses "process"/],
  [`(() => {}).constructor("return 1")();`, /reads "\.constructor"/],
  [`const build = (async () => {})["constructor"];`, /reads "\.constructor"/],
  [`const build = task?.constructor;`, /reads "\.constructor"/],
  [`const { constructor: build } = () => {};`, /reads "\.constructor"/],
  [`const { constructor } = () => {};`, /reads "\.constructor"/],
  [`const { "constructor": build } = () => {};`, /reads "\.constructor"/],
  [`const a = ;`, /^main\.ts line 1 can't be parsed: /],
  [`function broken( {`, /can't be parsed/],
];

// An expression behind "extends" or before type arguments is evaluated, though TypeScript counts it among the types.
const REFUSED_AS_TYPE_NODES: [string, RegExp][] = [
  [`class C extends require("./x.cjs") {}`, /uses "require"/],
  [`class F extends Function {}`, /uses "Function"/],
  [`class C extends eval("Object") {}`, /uses "eval"/],
  [`class C extends Deno.Command {}`, /uses "Deno\.Command"/],
  [`const load = require<any>;`, /uses "require"/],
  [`const build = Function<any>;`, /uses "Function"/],
  [`new (class extends Worker {})();`, /uses "Worker"/],
  [`const C = class extends globalThis.eval("Object") {};`, /uses "eval"/],
];

const ALLOWED = [
  `import { defineAction, z } from "@powerloom/action-sdk";`,
  `import type { Outcome } from "@powerloom/action-sdk";`,
  `import { helper } from "./lib/helper.ts"; export * from "./other.js";`,
  `import data from "./data.json" with { type: "json" };`,
  `let task: Function; let run: typeof eval;`,
  `const rules = { require: true, eval: 1, Function: "x" }; console.log(rules.require, rules.eval, rules["Function"]);`,
  `interface Steps { require(): void; eval: string }`,
  `defineAction({ async run(context) { return context.call("pbi.read", {}); } });`,
  `console.log(Deno.args, Deno["args"], globalThis.crypto.randomUUID(), globalThis.Deno.args);`,
  `pool.run(); shell.Command;`,
  `class Queue extends Base<Function> { constructor() { super(); } }`,
  `const rules = { constructor: 1, process: 2 }; console.log(rules.process);`,
  `type Build = Task["constructor"]; interface Steps { process(): void }`,
];

describe("the syntax an action may not use", () => {
  for (const [code, reason] of REFUSED) {
    it(`refuses ${code}`, () => {
      assert.match(problemOf(code) ?? "", reason);
    });
  }

  for (const path of ["main.ts", "main.js"]) {
    for (const [code, reason] of REFUSED_AS_TYPE_NODES) {
      it(`refuses ${code} in ${path}`, () => {
        assert.match(problemOf(code, path) ?? "", reason);
      });
    }
  }

  for (const code of ALLOWED) {
    it(`allows ${code}`, () => {
      assert.equal(problemOf(code), null);
    });
  }

  it("names the file and the line", () => {
    assert.match(problemOf("const a = 1;\n\neval('1');", "lib/helper.ts") ?? "", /^lib\/helper\.ts line 3 uses "eval"/);
  });

  it("lets a file in a folder import its neighbour above", () => {
    assert.equal(problemOf(`import { a } from "../main.ts";`, "lib/helper.ts"), null);
    assert.match(problemOf(`import { a } from "../../main.ts";`, "lib/helper.ts") ?? "", /imports/);
  });

  it("reads JavaScript files too", () => {
    assert.match(problemOf(`module.exports = require("../x.cjs");`, "old.cjs") ?? "", /uses "require"/);
  });

  it("leaves files that aren't code alone", () => {
    assert.equal(problemOf(`Run eval("x") to try it.`, "README.md"), null);
  });

  it("refuses code it can't read as Deno would", () => {
    const utf16 = Buffer.from('﻿await import("../x.ts");', "utf16le");

    assert.equal(syntaxProblem([{ path: "main.ts", content: utf16 }]), "main.ts isn't UTF-8 text.");
  });
});
