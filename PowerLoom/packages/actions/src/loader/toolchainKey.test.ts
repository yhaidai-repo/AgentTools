import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ruleFiles } from "./ruleFiles";
import { toolchainKey } from "./toolchainKey";
import { trustedSdk } from "./trustedSdk";

describe("the toolchain's key", () => {
  async function keyOf(denoVersion: string, timeoutSeconds: number): Promise<string> {
    const key = await toolchainKey(denoVersion, await trustedSdk(), timeoutSeconds);

    assert.ok(key.ok);

    return key.value;
  }

  it("is the same for the same toolchain", async () => {
    assert.equal(await keyOf("deno 2.5.6", 60), await keyOf("deno 2.5.6", 60));
  });

  it("changes with Deno's version and with a command's limit", async () => {
    const keys = [await keyOf("deno 2.5.6", 60), await keyOf("deno 2.5.7", 60), await keyOf("deno 2.5.6", 61)];

    assert.equal(new Set(keys).size, 3);
  });

  it("covers the sources that check and run a build, without the tests", async () => {
    const paths = (await ruleFiles()).map((file) => file.path);
    const rules = ["denoArguments.ts", "loader/syntaxProblem.ts", "loader/globalUseProblem.ts", "loader/sourcesProblem.ts", "loader/constants.ts"];

    assert.deepEqual(rules.filter((path) => !paths.includes(path)), []);
    assert.deepEqual(paths.filter((path) => /\.test\.ts$|testing\//.test(path)), []);
  });
});
