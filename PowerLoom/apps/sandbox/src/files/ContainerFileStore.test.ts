import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import type { ContainerExec } from "../docker/ContainerExec";
import type { ExecOptions } from "../models/ExecOptions";
import { ContainerFileStore } from "./ContainerFileStore";

// The store's scripts run by a local shell in place of the container's, with the same stdin. A short input stands for a stream that ended early.
function localExec(sent: (stdin: Buffer) => Buffer = (stdin) => stdin): ContainerExec {
  return {
    run: async (argv: string[], options: ExecOptions) => {
      const ran = spawnSync(argv[0], argv.slice(1), { input: sent(Buffer.isBuffer(options.stdin) ? options.stdin : Buffer.alloc(0)) });

      return { exitCode: ran.status ?? -1, stdout: ran.stdout, stderr: ran.stderr.toString("utf8") };
    },
  } as unknown as ContainerExec;
}

describe("the container file store's write", () => {
  const folder = mkdtempSync(join(tmpdir(), "file-store-")).split("\\").join("/");

  after(() => rmSync(folder, { recursive: true, force: true }));

  it("writes the whole content, folders included, and needs no end of input", async () => {
    await new ContainerFileStore(localExec()).write(`${folder}/a/b.txt`, "héllo\nworld\n");

    assert.equal(readFileSync(`${folder}/a/b.txt`, "utf8"), "héllo\nworld\n");
  });

  it("fails when fewer bytes arrive than were sent, instead of leaving a short file that looks written", async () => {
    const store = new ContainerFileStore(localExec((stdin) => stdin.subarray(0, 3)));

    await assert.rejects(store.write(`${folder}/short.txt`, "abcdefgh"), /Could not write .*short\.txt: fewer bytes arrived than the 8 sent/);
  });
});
