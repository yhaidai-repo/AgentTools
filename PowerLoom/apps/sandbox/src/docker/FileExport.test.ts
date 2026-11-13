import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import type { ContainerExec } from "./ContainerExec";
import { FileExport } from "./FileExport";

function fakeExec(stdout: string, exitCode: number, argvs: string[][]): ContainerExec {
  return {
    run: async (argv: string[]) => { argvs.push(argv); return { stdout: Buffer.from(stdout), stderr: Buffer.alloc(0), exitCode }; },
    streamTo: async (argv: string[], sink: PassThrough) => { argvs.push(argv); sink.write("bundle-bytes"); },
  } as unknown as ContainerExec;
}

describe("FileExport", () => {
  it("measures a file of the output folder with stat and allows it within the cap", async () => {
    const argvs: string[][] = [];
    const size = await new FileExport(fakeExec("1234\n", 0, argvs)).sizeOf("/workspace/.out/run.bundle", 5000);

    assert.deepEqual(size, { ok: true, value: 1234 });
    assert.deepEqual(argvs[0], ["stat", "-c", "%s", "--", "/workspace/.out/run.bundle"]);
  });

  it("refuses a file over the cap the caller allows", async () => {
    const size = await new FileExport(fakeExec("1234\n", 0, [])).sizeOf("/workspace/.out/run.bundle", 1000);

    assert.equal(size.ok, false);
    assert.match(size.ok ? "" : size.reason, /1234 bytes, over the 1000/);
  });

  it("refuses every path outside the output folder, spelled any way, without asking the container", async () => {
    const argvs: string[][] = [];
    const exports = new FileExport(fakeExec("1\n", 0, argvs));

    for (const path of ["/etc/passwd", "/workspace/.out/../secret", "/workspace/.outside/x", "/workspace/.out", "relative", "/workspace/.out/x\0y"]) {
      const size = await exports.sizeOf(path, 1000);

      assert.equal(size.ok, false, path);
    }

    assert.equal(argvs.length, 0);
  });

  it("says a missing file does not exist", async () => {
    const size = await new FileExport(fakeExec("", 1, [])).sizeOf("/workspace/.out/none.bundle", 1000);

    assert.equal(size.ok, false);
    assert.match(size.ok ? "" : size.reason, /doesn't exist/);
  });

  it("streams exactly the measured bytes of the normalized path into the sink", async () => {
    const argvs: string[][] = [];
    const sink = new PassThrough();

    await new FileExport(fakeExec("", 0, argvs)).stream("/workspace/.out//run.bundle", 12, sink);

    assert.deepEqual(argvs[0], ["head", "-c", "12", "--", "/workspace/.out/run.bundle"]);
    assert.equal(sink.read().toString(), "bundle-bytes");
  });
});
