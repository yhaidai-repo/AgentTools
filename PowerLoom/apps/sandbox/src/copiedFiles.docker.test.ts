import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import Docker from "dockerode";
import { MAX_COPIED_FILE_BYTES, SandboxClient, type SandboxInfo } from "@powerloom/sandbox";
import { SandboxRegistry } from "./docker/SandboxRegistry";
import { sendProblem } from "./http/httpIo";
import { SandboxRoutes } from "./http/SandboxRoutes";
import type { SandboxConfig } from "./models/SandboxConfig";
import type { MongoLocalRoutes } from "./mongolocal/MongoLocalRoutes";
import type { SqlLocalRoutes } from "./sqllocal/SqlLocalRoutes";

// A file copied into a sandbox as bytes (sandbox_copy_attachment's service side), against real Docker (opt-in: SANDBOX_DOCKER_IT=1), through the service's own
// HTTP routes and client, in a sandbox opened with NO repo and no worktree: the bytes arrive unchanged, as a file nobody can run, under a plain name only, within the
// caps, and the inspection tools of the image work on it. The tests that need the tools (file, unzip, 7z, tar, strings, xxd, exiftool) skip with a note when the image
// built before they were added lacks them.
const enabled = process.env.SANDBOX_DOCKER_IT === "1";
const OWNER_PREFIX = "wtit-";
const docker = new Docker();
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

function config(): SandboxConfig {
  return { cpus: 1, memoryMb: 1024, pidsLimit: 512, diskMb: 2048, tmpMb: 128, maxCommandMs: 60_000, maxSessions: 4, runtime: null, egressNetwork: null, ownerPrefix: OWNER_PREFIX, composeProject: null, imageCatalogPath: null } as SandboxConfig;
}

describe("copying a file into a sandbox with no repo (real Docker)", { skip: !enabled }, () => {
  let registry: SandboxRegistry;
  let server: Server;
  let client: SandboxClient;
  let sandbox: SandboxInfo;
  let hasTools = false;

  async function run(command: string): Promise<{ output: string; exitCode: number | null }> {
    const result = await client.run(sandbox.id, { command, timeoutMs: 60_000 });

    assert.ok(result.ok, result.ok ? "" : result.message);

    return { output: result.value.output, exitCode: result.value.exitCode };
  }

  async function copy(name: string, bytes: Uint8Array) {
    return client.copyFile(sandbox.id, name, bytes);
  }

  // The tools of a file-inspecting sandbox: skipped, not failed, with an image that has none of them.
  const needsTools = (action: () => Promise<void>) => async (context: { skip: (note: string) => void }) => {
    if (!hasTools) {
      return context.skip("the sandbox image has none of file, unzip, 7z, exiftool yet: rebuild it (docker build -t powerloom-sandbox - < Dockerfile.sandbox)");
    }

    return action();
  };

  before(async () => {
    registry = new SandboxRegistry(docker, config());
    server = createServer((request, response) => void new SandboxRoutes(registry, {} as SqlLocalRoutes, {} as MongoLocalRoutes).handle(request, response).catch((error) => sendProblem(response, 500, String(error))));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    client = new SandboxClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, "token");

    const opened = await client.open({ owner: `${OWNER_PREFIX}run-copy`, ttlMinutes: 10 });

    assert.ok(opened.ok, opened.ok ? "" : opened.message);
    sandbox = opened.value;
    hasTools = (await run("command -v file unzip 7z tar strings xxd hexdump exiftool | wc -l")).output.trim() === "8";
  });

  after(async () => {
    await registry?.removeWhere(() => true);
    server?.closeAllConnections();
    server?.close();
  });

  it("opens with an empty workspace, as the sandbox user, with nothing of a repo", async () => {
    assert.equal((await run("id -u")).output.trim(), "1000");
    assert.equal((await run("ls -A /workspace | grep -v '^.out$' | sort | tr '\n' ' '")).output.trim(), "extracted files");
    assert.equal((await run("find /workspace/files /workspace/extracted -mindepth 1 | wc -l")).output.trim(), "0");
  });

  it("brings the bytes unchanged: a binary with zero bytes and every byte value, the sha256 the service answers is the one the sandbox computes on the file, and the size is right", async () => {
    const bytes = Buffer.concat([randomBytes(300_000), Buffer.from(Array.from({ length: 256 }, (_, value) => value)), Buffer.from([0, 0, 0, 13, 10, 13, 10])]);
    const copied = await copy("ATT-12-sample.bin", bytes);

    assert.ok(copied.ok, copied.ok ? "" : copied.message);
    assert.deepEqual(copied.value, { path: "/workspace/files/ATT-12-sample.bin", bytes: bytes.length, sha256: sha(bytes) });
    assert.equal((await run("sha256sum /workspace/files/ATT-12-sample.bin")).output.split(" ")[0], sha(bytes));
    assert.equal((await run("stat -c %s /workspace/files/ATT-12-sample.bin")).output.trim(), String(bytes.length));
  });

  it("makes a file nobody can run: owner-only rights, no execute bit, and running it is refused by the system", async () => {
    await copy("run-me.sh", Buffer.from("#!/bin/sh\necho EXECUTED\n"));

    assert.equal((await run("stat -c '%a %U' /workspace/files/run-me.sh")).output.trim(), "600 sandbox");
    assert.equal((await run("[ -x /workspace/files/run-me.sh ] && echo yes || echo no")).output.trim(), "no");

    const direct = await run("/workspace/files/run-me.sh 2>&1; echo exit=$?");

    assert.doesNotMatch(direct.output, /EXECUTED/);
    assert.match(direct.output, /Permission denied/);
  });

  it("replaces a file of the same name, a link included, without following the link", async () => {
    await run("mkdir -p /workspace/files && echo precious > /workspace/precious.txt && ln -s /workspace/precious.txt /workspace/files/linked.txt");

    const copied = await copy("linked.txt", Buffer.from("from the attachment"));

    assert.ok(copied.ok);
    assert.equal((await run("cat /workspace/precious.txt")).output.trim(), "precious", "what the link led to is untouched");
    assert.equal((await run("[ -L /workspace/files/linked.txt ] && echo link || echo file")).output.trim(), "file");
    assert.equal((await run("cat /workspace/files/linked.txt")).output.trim(), "from the attachment");
  });

  it("refuses a name with a folder, a `..`, an absolute path or odd characters, and writes nothing outside the folder", async () => {
    await run("rm -f /workspace/escape.txt /tmp/escape.txt");

    for (const name of ["../escape.txt", "..%2Fescape.txt", "/tmp/escape.txt", "a/b.txt", "..", ".hidden", "x;touch y", "-rf"]) {
      const refused = await copy(name, Buffer.from("x"));

      assert.equal(refused.ok, false, name);
    }

    assert.equal((await run("ls /workspace/escape.txt /tmp/escape.txt 2>&1 | grep -c 'No such file'")).output.trim(), "2");
  });

  it("takes a file of exactly the cap and refuses one byte more, without a partial file left", async () => {
    const full = Buffer.alloc(MAX_COPIED_FILE_BYTES, 0x61);
    const accepted = await copy("exactly-the-cap.bin", full);

    assert.ok(accepted.ok, accepted.ok ? "" : accepted.message);
    assert.equal(accepted.value.sha256, sha(full));

    const over = await copy("one-more.bin", Buffer.alloc(MAX_COPIED_FILE_BYTES + 1, 0x62));

    assert.equal(over.ok, false);
    assert.match(over.ok ? "" : over.message, /over the 20 MB|doesn't answer/);
    assert.equal((await run("ls /workspace/files/one-more.bin 2>&1 | grep -c 'No such file'")).output.trim(), "1");
    await run("rm -f /workspace/files/*");
  });

  it("refuses a copy that would make the copied files weigh more than the total together, and keeps what was copied", async () => {
    const block = Buffer.alloc(MAX_COPIED_FILE_BYTES, 0x63);

    for (let index = 0; index < 5; index++) {
      assert.ok((await copy(`block-${index}.bin`, block)).ok, `block ${index}`);
    }

    const refused = await copy("one-too-many.bin", Buffer.alloc(1024, 1));

    assert.equal(refused.ok, false);
    assert.match(refused.ok ? "" : refused.message, /weigh more than .* together/);
    assert.equal((await run("ls /workspace/files | wc -l")).output.trim(), "5");
    await run("rm -f /workspace/files/*");
  });

  it("lets the inspection tools look at an archive, a tar and a picture: file, unzip, 7z, tar, strings, xxd, hexdump, exiftool", needsTools(async () => {
    await run(`python3 - <<'PY'
import zipfile, tarfile, io
z = zipfile.ZipFile('/tmp/sample.zip', 'w')
z.writestr('hello.txt', 'hello from the archive')
z.writestr('../evil.txt', 'zip slip')
z.close()
t = tarfile.open('/tmp/sample.tar', 'w')
data = b'inside the tar'
info = tarfile.TarInfo('note.txt'); info.size = len(data)
t.addfile(info, io.BytesIO(data))
t.close()
PY`);

    const read = async (path: string) => Buffer.from((await run(`base64 -w0 ${path}`)).output.trim(), "base64");
    const zip = await read("/tmp/sample.zip");
    const tar = await read("/tmp/sample.tar");

    assert.ok((await copy("ATT-1-sample.zip", zip)).ok);
    assert.ok((await copy("ATT-2-sample.tar", tar)).ok);

    assert.match((await run("file /workspace/files/ATT-1-sample.zip")).output, /Zip archive data/);
    assert.match((await run("unzip -l /workspace/files/ATT-1-sample.zip")).output, /hello\.txt/);
    assert.match((await run("7z l /workspace/files/ATT-1-sample.zip")).output, /hello\.txt/);
    assert.match((await run("tar -tvf /workspace/files/ATT-2-sample.tar")).output, /note\.txt/);
    assert.match((await run("strings -n 8 /workspace/files/ATT-1-sample.zip | head -20")).output, /hello/);
    assert.match((await run("xxd /workspace/files/ATT-1-sample.zip | head -2")).output, /504b 0304/);
    assert.match((await run("hexdump -C /workspace/files/ATT-1-sample.zip | head -2")).output, /50 4b 03 04/);
    assert.match((await run("exiftool /workspace/files/ATT-1-sample.zip")).output, /File Type\s*:\s*ZIP/);
  }));

  it("opens an archive with a `../` entry only inside the folder for it: the entry that climbs out is skipped, and nothing lands beside it", needsTools(async () => {
    await run("rm -rf /workspace/extracted /workspace/evil.txt && mkdir -p /workspace/extracted");

    const opened = await run("unzip -o /workspace/files/ATT-1-sample.zip -d /workspace/extracted 2>&1; echo exit=$?");

    assert.match(opened.output, /hello\.txt/);
    assert.equal((await run("cat /workspace/extracted/hello.txt")).output.trim(), "hello from the archive");
    assert.equal((await run("ls /workspace/evil.txt 2>&1 | grep -c 'No such file'")).output.trim(), "1");
  }));
});
