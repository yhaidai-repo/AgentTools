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
import type { MongoLocalRoutes } from "./mongolocal/MongoLocalRoutes";
import type { SqlLocalRoutes } from "./sqllocal/SqlLocalRoutes";

// The hard size limits of a sandbox, against real Docker (opt-in: SANDBOX_DOCKER_IT=1), through the service's own routes: a small compressed file that expands past every cap
// stops where the cap is and the sandbox lives on; the folders for copied and extracted files are noexec; no one file a command writes passes the file limit; and a command
// that fills the volume, by whatever it runs (a call, a session, a background process, a process that detached or took another name, a full process limit), gets the whole
// container stopped and removed by the service, and the agent told why. The tests that make the bomb need bzip2 in the image (built into Dockerfile.sandbox's inspection tools); they skip without it.
const enabled = process.env.SANDBOX_DOCKER_IT === "1";
const OWNER_PREFIX = "wtit-";
const docker = new Docker();
const MB = 1024 * 1024;
const BOMB_MB = SCRATCH_MB + 128;

function config(diskMb: number, pidsLimit = 512): SandboxConfig {
  return { cpus: 1, memoryMb: 1536, pidsLimit, diskMb, tmpMb: 128, maxCommandMs: 120_000, maxSessions: 4, runtime: null, egressNetwork: null, ownerPrefix: OWNER_PREFIX, composeProject: null, imageCatalogPath: null } as SandboxConfig;
}

describe("the size limits of a sandbox (real Docker)", { skip: !enabled }, () => {
  const registries: SandboxRegistry[] = [];
  const servers: Server[] = [];

  async function serve(diskMb: number, pidsLimit = 512): Promise<SandboxClient> {
    const registry = new SandboxRegistry(docker, config(diskMb, pidsLimit));
    const server = createServer((request, response) => void new SandboxRoutes(registry, {} as SqlLocalRoutes, {} as MongoLocalRoutes).handle(request, response).catch((error) => sendProblem(response, 500, String(error))));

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

  describe("a sandbox whose disk passes the cap is stopped as a whole", () => {
    const FILL = "dd if=/dev/zero of=/workspace/fill bs=1M count=200 status=none";
    const WRITER_LOOP = "while :; do dd if=/dev/zero bs=1M count=20 status=none >> /workspace/fill; sleep 1; done";
    const DETACHED = `setsid -f bash -c '${WRITER_LOOP}' < /dev/null > /dev/null 2>&1`;
    // The writer wears the name of the sandbox's own main process: a script called `infinity` run as `sleep`, which ps shows as `sleep infinity`.
    const DISGUISED = `cd /workspace && printf '%s\\n' '${WRITER_LOOP}' > infinity && setsid -f bash -c 'exec -a sleep bash infinity' < /dev/null > /dev/null 2>&1`;
    const STOPPED = /was stopped and removed because/;

    const containerIsGone = async (id: string) => docker.getContainer(`powerloom-sandbox-${id}`).inspect().then(() => false, (error: { statusCode?: number }) => error.statusCode === 404);

    // The guard measures every 5 s: the container is gone within this long, or the test fails.
    async function untilGone(id: string, limitMs = 45_000): Promise<number> {
      for (let waited = 0; waited < limitMs; waited += 1_000) {
        if (await containerIsGone(id)) {
          return waited;
        }

        await new Promise((resolve) => setTimeout(resolve, 1_000));
      }

      assert.fail(`the container of ${id} was still there after ${limitMs} ms`);
    }

    // What the agent is told by its next call, and that the service itself is well: it lists, and it opens a new sandbox.
    async function afterwards(client: SandboxClient, id: string) {
      const told = await client.run(id, { command: "echo hello", timeoutMs: 30_000 });
      const listed = await client.list(OWNER_PREFIX);
      const fresh = await open(client, `fresh-${id}`, false);

      assert.equal(told.ok, false);
      assert.match(told.ok ? "" : told.message, STOPPED);
      assert.ok(listed.ok && !listed.value.some((entry) => entry.id === id));
      assert.equal((await run(client, fresh.id, "echo alive")).output.trim(), "alive");

      return told.ok ? "" : told.message;
    }

    it("stops a call that fills the disk while it runs, and says so in its output", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "call", false);
      const started = Date.now();
      const ran = await run(client, sandbox.id, `${FILL}; sleep 90; echo finished`);

      assert.ok(Date.now() - started < 60_000, `stopped after ${Date.now() - started} ms, not at the end of the sleep`);
      assert.match(ran.output, /\[The sandbox was stopped and removed: the workspace uses \d+ MB, over its 40 MB cap/);
      assert.doesNotMatch(ran.output, /finished/);
      await untilGone(sandbox.id, 5_000);
      await afterwards(client, sandbox.id);
    });

    it("stops an exec_command session that fills the disk, and the next call on the sandbox is told why", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "session", false);
      const started = await client.startSession(sandbox.id, { command: `${FILL}; sleep 120`, yieldMs: 500, maxChars: 20_000 });

      assert.ok(started.ok, started.ok ? "" : started.message);
      await untilGone(sandbox.id);

      const read = await client.writeStdin(sandbox.id, started.value.sessionId, { chars: "", yieldMs: 500, maxChars: 4_000 });

      assert.equal(read.ok, false);
      assert.match(read.ok ? "" : read.message, STOPPED);
      await afterwards(client, sandbox.id);
    });

    it("stops a background process that fills the disk", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "background", false);
      const started = await client.startBackground(sandbox.id, { command: `${FILL}; sleep 120`, yieldMs: 300, maxChars: 4_000 });

      assert.ok(started.ok, started.ok ? "" : started.message);
      await untilGone(sandbox.id);
      await afterwards(client, sandbox.id);
    });

    it("stops a writer that detached with setsid -f from run_command, which nothing tracks any more", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "detached-command", false);
      const started = await run(client, sandbox.id, `${DETACHED}; echo started`);

      assert.match(started.output, /started/);
      await untilGone(sandbox.id);
      await afterwards(client, sandbox.id);
    });

    it("stops a writer that detached with setsid -f from inside a terminal session", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "detached-session", false);
      const started = await client.startSession(sandbox.id, { command: `${DETACHED}; echo started`, yieldMs: 1_000, maxChars: 4_000 });

      assert.ok(started.ok, started.ok ? "" : started.message);
      await untilGone(sandbox.id);
      await afterwards(client, sandbox.id);
    });

    it("stops a writer that has taken the name of the sandbox's own main process, `sleep infinity`", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "disguised", false);
      const started = await run(client, sandbox.id, `${DISGUISED}; sleep 1; pgrep -fx 'sleep infinity' | wc -l`);

      assert.equal(started.output.trim().split("\n").at(-1), "2", "the writer and the sandbox's main process both show as `sleep infinity`");
      await untilGone(sandbox.id);
      await afterwards(client, sandbox.id);
    });

    // A process table that is full does not by itself stop a sandbox: an exec joins the container's cgroup without a fork, so on some hosts (Docker Desktop's) the guard still measures.
    // What the proof needs is a writer that works with the table full: bash fills it with sleeps, then writes 100 MB with builtins only (printf into an open descriptor forks nothing).
    // Where the guard cannot measure, it stops the sandbox once the size has been unknown too long; where it can, it sees the 100 MB. Either way the sandbox is stopped.
    const FILL_THE_PROCESS_TABLE = "for i in {1..300}; do sleep 600 & done";
    const WRITE_WITHOUT_FORKING = 'exec 3>>/workspace/fill; for i in {1..100}; do printf "%1048576s" x >&3; done';

    it("stops a sandbox whose process limit is full, whether or not anything can be measured any more", async () => {
      const client = await serve(40, 48);
      const sandbox = await open(client, "pids", false);
      const started = await run(client, sandbox.id, `setsid -f bash -c '${FILL_THE_PROCESS_TABLE}; ${WRITE_WITHOUT_FORKING}; sleep 600' < /dev/null > /dev/null 2>&1; echo started`);

      assert.match(started.output, /started/);
      // The guard lets the size stay unknown for 90 s, measurements that do not answer included, before it stops the sandbox.
      await untilGone(sandbox.id, 150_000);

      const told = await afterwards(client, sandbox.id);

      assert.match(told, /could not be measured|over its 40 MB cap/);
    });

    // KI-010: bytes that a plain `du` as the sandbox user does not see. The writers use builtins only (20 MB of printf into a descriptor opened beforehand), once a second.
    const WRITE_20_MB = 'printf "%20971520s" x >&3';
    const detachedWriter = (setup: string) => `setsid -f bash -c '${setup}; while :; do ${WRITE_20_MB}; sleep 1; done' < /dev/null > /dev/null 2>&1; echo started`;

    it("stops a sandbox whose writer holds a file open in a folder made chmod 000, which du cannot read", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "hidden", false);
      const started = await run(client, sandbox.id, detachedWriter("mkdir /workspace/hidden; exec 3>>/workspace/hidden/fill; chmod 000 /workspace/hidden"));

      assert.match(started.output, /started/);
      await untilGone(sandbox.id);
      assert.match(await afterwards(client, sandbox.id), /could not be measured|over its 40 MB cap/);
    });

    it("stops a sandbox whose writer keeps writing to a file that was deleted while open, which no du sees", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "deleted", false);
      const started = await run(client, sandbox.id, detachedWriter("exec 3>>/workspace/fill; rm /workspace/fill"));

      assert.match(started.output, /started/);
      await untilGone(sandbox.id);
      assert.match(await afterwards(client, sandbox.id), /the workspace uses \d+ MB, over its 40 MB cap/);
    });

    it("stops a sandbox whose writer only has the deleted file mapped (descriptor closed), which neither du nor the descriptors show", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "mapped", false);
      const mapper = "import mmap,os,time; f=open(\"/workspace/m\",\"w+b\"); f.truncate(125829120); m=mmap.mmap(f.fileno(),0); os.unlink(\"/workspace/m\"); f.close(); [m.__setitem__(i,1) for i in range(0,len(m),4096)]; time.sleep(600)";
      const started = await run(client, sandbox.id, `setsid -f python3 -c '${mapper}' < /dev/null > /dev/null 2>&1; echo started`);

      assert.match(started.output, /started/);
      await untilGone(sandbox.id);
      assert.match(await afterwards(client, sandbox.id), /the workspace uses \d+ MB, over its 40 MB cap/);
    });

    it("refuses a session or a background process while the disk is over the cap, measured at once", async () => {
      const client = await serve(40);
      const sandbox = await open(client, "refused", false);

      await run(client, sandbox.id, FILL);

      const session = await client.startSession(sandbox.id, { command: "echo hi", yieldMs: 300, maxChars: 4_000 });
      const background = await client.startBackground(sandbox.id, { command: "echo hi", yieldMs: 300, maxChars: 4_000 });

      assert.equal(session.ok, false);
      assert.match(session.ok ? "" : session.message, /Not run: the workspace uses \d+ MB, over its 40 MB cap|was stopped and removed/);
      assert.equal(background.ok, false);
    });
  });
});
