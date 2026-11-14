import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import { describe, it } from "node:test";
import { MAX_COPIED_FILE_BYTES, MAX_COPIED_TOTAL_BYTES } from "@powerloom/sandbox";
import type { ContainerExec } from "../docker/ContainerExec";
import type { ExecOptions } from "../models/ExecOptions";
import type { ExecResult } from "../models/ExecResult";
import { CopiedFiles } from "./CopiedFiles";

const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

// A request with a body, as Node hands it to the route: a readable with its headers.
function requestOf(body: Buffer, headers: Record<string, string> = { "content-length": String(body.length) }): IncomingMessage {
  return Object.assign(Readable.from([body]), { headers }) as unknown as IncomingMessage;
}

const ok = (stdout = ""): ExecResult => ({ exitCode: 0, stdout: Buffer.from(stdout), stderr: "" });

// A container whose exec records what it was asked. The copy script (the one that takes the bytes) answers by `copy`; the hash exec reads back what was sent unless `hash`
// says otherwise; the removal of a file succeeds.
class FakeExec {
  readonly calls: { argv: string[]; stdin: Buffer | undefined }[] = [];
  private sent: Buffer = Buffer.alloc(0);

  constructor(private readonly copy: () => ExecResult = () => ok(), private readonly hash: (sent: Buffer) => ExecResult = (sent) => ok(`${sha(sent)}\n`)) {}

  async run(argv: string[], options: ExecOptions): Promise<ExecResult> {
    const stdin = options.stdin as Buffer | undefined;

    this.calls.push({ argv, stdin });

    if (argv[0] === "rm") {
      return ok();
    }

    if (stdin !== undefined) {
      this.sent = stdin;

      return this.copy();
    }

    return this.hash(this.sent);
  }

  get removals(): string[][] {
    return this.calls.filter((call) => call.argv[0] === "rm").map((call) => call.argv);
  }
}

function copiedFilesOver(exec: FakeExec): CopiedFiles {
  return new CopiedFiles(exec as unknown as ContainerExec);
}

describe("CopiedFiles", () => {
  it("writes the bytes as they came, into the copied-files folder, and answers the path, the size and the sha256 the sandbox read back", async () => {
    const bytes = Buffer.concat([randomBytes(5000), Buffer.from([0, 0, 255, 10, 13])]);
    const exec = new FakeExec();
    const copied = await copiedFilesOver(exec).copy("ATT-12-invoice.zip", requestOf(bytes));

    assert.deepEqual(copied, { ok: true, value: { path: "/workspace/files/ATT-12-invoice.zip", bytes: bytes.length, sha256: sha(bytes) } });
    assert.equal(exec.calls.length, 2);
    assert.ok(exec.calls[0].stdin?.equals(bytes), "the bytes on stdin are the bytes sent");
    assert.deepEqual(exec.calls[0].argv.slice(0, 2), ["sh", "-c"]);
    assert.deepEqual(exec.calls[0].argv.slice(3), ["sh", "/workspace/files/ATT-12-invoice.zip", String(bytes.length), String(MAX_COPIED_TOTAL_BYTES)]);
  });

  it("copies an empty file, and a file of exactly the cap", async () => {
    const full = Buffer.alloc(MAX_COPIED_FILE_BYTES, 7);

    assert.equal((await copiedFilesOver(new FakeExec()).copy("empty.bin", requestOf(Buffer.alloc(0)))).ok, true);
    assert.equal((await copiedFilesOver(new FakeExec()).copy("full.bin", requestOf(full))).ok, true);
  });

  it("makes a file nobody can run, and replaces an older one of that name, with the size checked and the hash read back", async () => {
    const exec = new FakeExec();

    await copiedFilesOver(exec).copy("a.bin", requestOf(Buffer.from("x")));

    const script = exec.calls[0].argv[2];

    assert.match(script, /umask 077/);
    assert.match(script, /rm -f -- "\$1"/);
    assert.match(script, /head -c "\$2" > "\$1"/);
    assert.match(script, /stat -c %s/);
    assert.doesNotMatch(script, /sha256sum/);
    assert.doesNotMatch(script, /chmod/);
    assert.match(exec.calls[1].argv[2], /sha256sum/);
    assert.deepEqual(exec.calls[1].argv.slice(3), ["sh", "/workspace/files/a.bin"]);
  });

  it("refuses a name with a folder, a `..`, an absolute path or odd characters, and asks the container nothing", async () => {
    const exec = new FakeExec();

    for (const name of ["../x", "a/b", "/etc/passwd", "..", ".hidden", "a;b", "", "x".repeat(121)]) {
      const copied = await copiedFilesOver(exec).copy(name, requestOf(Buffer.from("x")));

      assert.equal(copied.ok, false, JSON.stringify(name));
    }

    assert.deepEqual(exec.calls, []);
  });

  it("refuses a file that says it is over the cap before reading it, and one that proves to be over it while it is read", async () => {
    const exec = new FakeExec();
    const declared = await copiedFilesOver(exec).copy("big.bin", requestOf(Buffer.alloc(1), { "content-length": String(MAX_COPIED_FILE_BYTES + 1) }));
    const streamed = await copiedFilesOver(exec).copy("big.bin", requestOf(Buffer.alloc(MAX_COPIED_FILE_BYTES + 1), {}));

    assert.equal(declared.ok, false);
    assert.match(declared.ok ? "" : declared.reason, /over the 20 MB/);
    assert.equal(streamed.ok, false);
    assert.match(streamed.ok ? "" : streamed.reason, /over the 20 MB/);
    assert.deepEqual(exec.calls, []);
  });

  it("refuses with the container's reason when the copied files would weigh too much together", async () => {
    const exec = new FakeExec(() => ({ exitCode: 6, stdout: Buffer.alloc(0), stderr: "" }));
    const copied = await copiedFilesOver(exec).copy("a.bin", requestOf(Buffer.from("x")));

    assert.equal(copied.ok, false);
    assert.match(copied.ok ? "" : copied.reason, /would weigh more than 100 MB together/);
  });

  it("fails, not refuses, when the container could not write it, and when what it read back is not what was sent, and leaves no file behind", async () => {
    const broken = new FakeExec(() => ({ exitCode: 5, stdout: Buffer.alloc(0), stderr: "fewer bytes arrived than the 1 sent\n" }));
    const altered = new FakeExec(() => ok(), () => ok(`${"0".repeat(64)}\n`));
    const unreadable = new FakeExec(() => ok(), () => ok(""));

    await assert.rejects(copiedFilesOver(broken).copy("a.bin", requestOf(Buffer.from("x"))), /fewer bytes arrived/);
    await assert.rejects(copiedFilesOver(altered).copy("a.bin", requestOf(Buffer.from("x"))), /is not what was sent/);
    await assert.rejects(copiedFilesOver(unreadable).copy("a.bin", requestOf(Buffer.from("x"))), /unreadable/);

    for (const exec of [broken, altered, unreadable]) {
      assert.deepEqual(exec.removals, [["rm", "-f", "--", "/workspace/files/a.bin"]]);
    }
  });

  it("keeps the file when the copy checks out", async () => {
    const exec = new FakeExec();

    await copiedFilesOver(exec).copy("a.bin", requestOf(Buffer.from("x")));

    assert.deepEqual(exec.removals, []);
  });
});
