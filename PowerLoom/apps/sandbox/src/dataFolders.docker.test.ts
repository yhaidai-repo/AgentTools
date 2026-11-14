import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import Docker from "dockerode";
import { SandboxClient, type SandboxInfo } from "@powerloom/sandbox";
import { SandboxRegistry } from "./docker/SandboxRegistry";
import { SCRATCH_MB } from "./docker/sandboxContainerOptions";
import { sendProblem } from "./http/httpIo";
import { SandboxRoutes } from "./http/SandboxRoutes";
import type { SandboxConfig } from "./models/SandboxConfig";
import type { SqlLocalRoutes } from "./sqllocal/SqlLocalRoutes";

// The hard size limits of a sandbox, against real Docker (opt-in: SANDBOX_DOCKER_IT=1), through the service's own routes: a small compressed file that expands past every cap
// stops where the cap is and the sandbox lives on; the folders for copied and extracted files are noexec; no one file a command writes passes the file limit; and a command
// that fills the volume is stopped while it runs. The tests that make the bomb need bzip2 in the image (built into Dockerfile.sandbox's inspection tools); they skip without it.
const enabled = process.env.SANDBOX_DOCKER_IT === "1";
const OWNER_PREFIX = "wtit-";
const docker = new Docker();
const MB = 1024 * 1024;
const BOMB_MB = SCRATCH_MB + 128;

function config(diskMb: number): SandboxConfig {
  return { cpus: 1, memoryMb: 1536, pidsLimit: 512, diskMb, tmpMb: 128, maxCommandMs: 120_000, maxSessions: 4, runtime: null, egressNetwork: null, ownerPrefix: OWNER_PREFIX, composeProject: null, imageCatalogPath: null } as SandboxConfig;
}

describe("the size limits of a sandbox (real Docker)", { skip: !enabled }, () => {
  const registries: SandboxRegistry[] = [];
  const servers: Server[] = [];

  async function serve(diskMb: number): Promise<SandboxClient> {
    const registry = new SandboxRegistry(docker, config(diskMb));
    const server = createServer((request, response) => void new SandboxRoutes(registry, {} as SqlLocalRoutes).handle(request, response).catch((error) => sendProblem(response, 500, String(error))));

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    registries.push(registry);
    servers.push(server);

    return new SandboxClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, "token");
  }

  async function open(client: SandboxClient, name: string, scratch: boolean): Promise<SandboxInfo> {
    const opened = await client.open({ owner: `${OWNER_PREFIX}${name}`, ttlMinutes: 10, ...(scratch ? { scratch: true } : {}) });

    assert.ok(opened.ok, opened.ok ? "" : opened.message);

    return opened.value;
  }

  async function run(client: SandboxClient, id: string, command: string, timeoutMs = 120_000) {
    const answer = await client.run(id, { command, timeoutMs });

    assert.ok(answer.ok, answer.ok ? "" : answer.message);

    return answer.value;
  }

  after(async () => {
    await Promise.all(registries.map((registry) => registry.removeWhere(() => true)));
    servers.forEach((server) => { server.closeAllConnections(); server.close(); });
  });

  describe("a sandbox with no repo", () => {
    let client: SandboxClient;
    let sandbox: SandboxInfo;
    let hasBzip2 = false;

    before(async () => {
      client = await serve(2048);
      sandbox = await open(client, "scratch", true);
      hasBzip2 = (await run(client, sandbox.id, "command -v bzip2 | wc -l")).output.trim() === "1";
    });

    const needsBzip2 = (action: () => Promise<void>) => async (context: { skip: (note: string) => void }) => (hasBzip2 ? action() : context.skip("the image has no bzip2: rebuild it from Dockerfile.sandbox"));

    it("has all of /workspace and both data folders on memory filesystems of a fixed size, and the data folders noexec", async () => {
      const kinds = (await run(client, sandbox.id, "stat -f -c %T /workspace /workspace/files /workspace/extracted | tr '\\n' ' '")).output.trim();
      const size = (await run(client, sandbox.id, "df -m --output=size /workspace | tail -1")).output.trim();
      const mounts = (await run(client, sandbox.id, "grep -E ' /workspace(/files|/extracted)? ' /proc/mounts")).output;

      assert.equal(kinds, "tmpfs tmpfs tmpfs");
      assert.equal(Number(size), SCRATCH_MB);
      assert.match(mounts, /\/workspace\/files tmpfs [^ ]*noexec/);
      assert.match(mounts, /\/workspace\/extracted tmpfs [^ ]*noexec/);
      assert.doesNotMatch(mounts.split("\n").find((line) => / \/workspace tmpfs /.test(line)) ?? "", /noexec/);
    });

    it("runs nothing from the data folders, even a program copied there and made executable", async () => {
      const ran = await run(client, sandbox.id, "cp /bin/true /workspace/extracted/program && chmod +x /workspace/extracted/program && /workspace/extracted/program; echo exit=$?");

      assert.match(ran.output, /Permission denied/);
      assert.match(ran.output, /exit=126/);
    });

    it("stops a bomb at the size of the folder it is extracted into, and the sandbox runs on", needsBzip2(async () => {
      const made = await run(client, sandbox.id, `head -c ${BOMB_MB * MB} /dev/zero | bzip2 -9 > /workspace/files/bomb.bz2; stat -c %s /workspace/files/bomb.bz2`);
      const small = Number(made.output.trim().split("\n").at(-1));
      const expanded = await run(client, sandbox.id, "bzip2 -dc /workspace/files/bomb.bz2 > /workspace/extracted/bomb; echo exit=$?; stat -c %s /workspace/extracted/bomb");
      const lines = expanded.output.trim().split("\n");
      const written = Number(lines.at(-1));

      assert.ok(small < 4096, `the bomb is small (${small} bytes)`);
      assert.doesNotMatch(lines.at(-2) ?? "", /exit=0/);
      assert.ok(written <= SCRATCH_MB * MB, `${written} bytes written stay within the ${SCRATCH_MB} MB of the folder`);
      assert.ok(written > (SCRATCH_MB - 8) * MB, "it was let fill the folder, not stopped early");
      assert.equal((await run(client, sandbox.id, "echo alive")).output.trim(), "alive");
      assert.equal((await run(client, sandbox.id, "rm /workspace/extracted/bomb && echo removed")).output.trim(), "removed");
    }));

    it("stops the same bomb extracted anywhere else in /workspace, at the size of the workspace", needsBzip2(async () => {
      const expanded = await run(client, sandbox.id, "bzip2 -dc /workspace/files/bomb.bz2 > /workspace/loose; echo exit=$?; stat -c %s /workspace/loose");
      const written = Number(expanded.output.trim().split("\n").at(-1));

      assert.ok(written <= SCRATCH_MB * MB, `${written} bytes written stay within the ${SCRATCH_MB} MB of the workspace`);
      assert.equal((await run(client, sandbox.id, "echo alive")).output.trim(), "alive");
    }));
  });

  describe("a sandbox with no repo whose command prints a bomb", () => {
    it("stops the output file at the size of its own filesystem, and the next command still starts", async (context) => {
      const client = await serve(2048);
      const sandbox = await open(client, "printed", true);

      if ((await run(client, sandbox.id, "command -v bzip2 | wc -l")).output.trim() !== "1") {
        return context.skip("the image has no bzip2: rebuild it from Dockerfile.sandbox");
      }

      await run(client, sandbox.id, `head -c ${BOMB_MB * MB} /dev/zero | bzip2 -9 > /workspace/files/bomb.bz2`);

      const printed = await client.run(sandbox.id, { command: "bzip2 -dc /workspace/files/bomb.bz2", timeoutMs: 120_000 });

      assert.ok(printed.ok, printed.ok ? "" : printed.message);
      assert.equal((await run(client, sandbox.id, "echo alive")).output.trim(), "alive");
      assert.equal((await run(client, sandbox.id, "echo still alive")).output.trim(), "still alive");
    });
  });

  describe("a sandbox with a workspace volume", () => {
    let client: SandboxClient;
    let sandbox: SandboxInfo;

    before(async () => {
      client = await serve(2048);
      sandbox = await open(client, "volume", false);
    });

    it("keeps the volume for the workspace and bounds the two data folders only", async () => {
      const kinds = (await run(client, sandbox.id, "stat -f -c %T /workspace/files /workspace/extracted | tr '\\n' ' '")).output.trim();
      const mounts = (await run(client, sandbox.id, "grep -E ' /workspace ' /proc/mounts | wc -l")).output.trim();

      assert.equal(kinds, "tmpfs tmpfs");
      assert.equal(mounts, "1");
      assert.notEqual((await run(client, sandbox.id, "stat -f -c %T /workspace")).output.trim(), "tmpfs");
    });

    it("gives every command the file size limit: the shell says so, and a file stops growing at it", async () => {
      const limit = (await run(client, sandbox.id, "ulimit -f")).output.trim();
      const written = await run(client, sandbox.id, "dd if=/dev/zero of=/workspace/big bs=1M count=1200 status=none; echo exit=$?; stat -c %s /workspace/big; rm -f /workspace/big");
      const lines = written.output.trim().split("\n");

      assert.equal(limit, String(1024 * 1024));
      assert.equal(Number(lines.at(-1)), 1024 * MB);
      assert.doesNotMatch(lines.join("\n"), /exit=0/);
    });
  });

  describe("a sandbox whose workspace passes its cap while a terminal session or a background process runs", () => {
    const FILL = "dd if=/dev/zero of=/workspace/fill bs=1M count=200 status=none";

    // Reads a session with empty writes until its process has ended, within the time the guard needs.
    async function untilEnded(client: SandboxClient, id: string, sessionId: string, firstOutput: string) {
      let output = firstOutput;

      for (let waited = 0; waited < 60_000; waited += 1_000) {
        const read = await client.writeStdin(id, sessionId, { chars: "", yieldMs: 1_000, maxChars: 20_000 });

        assert.ok(read.ok, read.ok ? "" : read.message);
        output += read.value.output;

        if (!read.value.running) {
          return { output, exitCode: read.value.exitCode, waited };
        }
      }

      return { output, exitCode: null, waited: 60_000 };
    }

    it("stops an exec_command session that fills the disk, and says why when it is read", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "session", false);
      const started = await client.startSession(sandbox.id, { command: `${FILL}; sleep 120`, yieldMs: 500, maxChars: 20_000 });

      assert.ok(started.ok, started.ok ? "" : started.message);
      assert.equal(started.value.running, true);

      const ended = await untilEnded(client, sandbox.id, started.value.sessionId, started.value.output);

      assert.ok(ended.waited < 40_000, `stopped after ${ended.waited} ms, not at the end of the sleep`);
      assert.match(ended.output, /\[Stopped: The workspace uses \d+ MB, over its 40 MB cap/);
    });

    it("stops a background process that fills the disk, and one that was started before another command filled it", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "background", false);
      const waiting = await client.startBackground(sandbox.id, { command: "sleep 120", yieldMs: 300, maxChars: 4_000 });

      assert.ok(waiting.ok, waiting.ok ? "" : waiting.message);

      const filled = await client.run(sandbox.id, { command: `${FILL}; echo filled`, timeoutMs: 60_000 });

      assert.ok(filled.ok && filled.value.output.includes("filled"));

      const ended = await untilEnded(client, sandbox.id, waiting.value.sessionId, waiting.value.output);

      assert.ok(ended.waited < 40_000, `stopped after ${ended.waited} ms, not at the end of the sleep`);
      assert.match(ended.output, /\[Stopped: The workspace uses \d+ MB, over its 40 MB cap/);
    });

    it("refuses to start a session or a background process over the cap, measured at once, and still lets a control character end a running one", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "refused", false);
      const running = await client.startSession(sandbox.id, { command: "cat", yieldMs: 300, maxChars: 4_000 });

      assert.ok(running.ok, running.ok ? "" : running.message);
      await client.run(sandbox.id, { command: FILL, timeoutMs: 60_000 });

      const session = await client.startSession(sandbox.id, { command: "echo hi", yieldMs: 300, maxChars: 4_000 });
      const background = await client.startBackground(sandbox.id, { command: "echo hi", yieldMs: 300, maxChars: 4_000 });
      const work = await client.writeStdin(sandbox.id, running.value.sessionId, { chars: "more work\n", yieldMs: 300, maxChars: 4_000 });

      assert.equal(session.ok, false);
      assert.match(session.ok ? "" : session.message, /over its 40 MB cap/);
      assert.equal(background.ok, false);
      assert.equal(work.ok === false || work.value.running === false, true, "new input is refused, or the guard had already ended the process");

      const end = await client.writeStdin(sandbox.id, running.value.sessionId, { chars: String.fromCharCode(4), yieldMs: 1_000, maxChars: 4_000 });

      assert.ok(end.ok, end.ok ? "" : end.message);
    });
  });

  describe("a sandbox whose workspace passes its cap while a command runs", () => {
    it("stops the command, says why, and keeps the sandbox", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "capped", false);
      const started = Date.now();
      const ran = await run(client, sandbox.id, "dd if=/dev/zero of=/workspace/fill bs=1M count=200 status=none; sleep 90; echo finished");

      assert.ok(Date.now() - started < 60_000, `stopped after ${Date.now() - started} ms, not at the end of the sleep`);
      assert.match(ran.output, /\[Stopped: The workspace uses \d+ MB, over its 40 MB cap/);
      assert.doesNotMatch(ran.output, /finished/);
      assert.equal(ran.timedOut, false);
      assert.ok((await client.list("wtit-")).ok);
    });
  });
});
