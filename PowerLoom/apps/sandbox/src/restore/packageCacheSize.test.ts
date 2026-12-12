import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PACKAGES } from "@powerloom/sandbox";
import type { ContainerExec } from "../docker/ContainerExec";
import { packageCacheSize } from "./packageCacheSize";

describe("packageCacheSize", () => {
  it("measures under timeout, so a large cache cannot keep du running past the progress poll", async () => {
    const argvs: string[][] = [];
    const exec = { run: async (argv: string[]) => { argvs.push(argv); return { exitCode: 0, stdout: Buffer.from("12\n2048\n"), stderr: "" }; } } as unknown as ContainerExec;

    const size = await packageCacheSize(exec);

    assert.deepEqual(size, { nugetPackages: 12, bytes: 2048 * 1024 });
    assert.deepEqual(argvs[0].slice(0, 4), ["timeout", "--kill-after=10s", "10s", "sh"]);
    assert.equal(argvs[0].at(-1), PACKAGES);
  });

  it("answers nothing for a measure that was cut off before it printed the size", async () => {
    const exec = { run: async () => ({ exitCode: 124, stdout: Buffer.from("12\n"), stderr: "" }) } as unknown as ContainerExec;

    assert.equal(await packageCacheSize(exec), null);
  });
});
