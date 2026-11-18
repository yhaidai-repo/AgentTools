import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import Docker from "dockerode";
import { codexTools, worktreeTools, type AgentRequest } from "@agenttools/runtime";
import { RunSandboxHandle, createSandboxFiles, createSandboxShell, type RunWorktreeSlot } from "@powerloom/agents";
import { SandboxClient } from "@powerloom/sandbox";
import { SandboxRegistry } from "../../sandbox/src/docker/SandboxRegistry";
import { sendProblem } from "../../sandbox/src/http/httpIo";
import { SandboxRoutes } from "../../sandbox/src/http/SandboxRoutes";
import type { SandboxConfig } from "../../sandbox/src/models/SandboxConfig";
import type { MongoLocalRoutes } from "../../sandbox/src/mongolocal/MongoLocalRoutes";
import type { SqlLocalRoutes } from "../../sandbox/src/sqllocal/SqlLocalRoutes";
import { OBJECTS_DIR, RUN_REPO, WORKTREE, WorktreeVolume } from "../../sandbox/src/testing/WorktreeVolume";
import { McpTools } from "./testing/McpTools";

// The secret repro of item AE (design docs/design/sandbox-shell.md §5 A7), repeated for a Codex run (stage 3, C2), with no paid model: the tools of the
// run's MCP server (Read, Edit, Write, Bash, as the runner builds them for a Codex run), called over real MCP, hand every command and every file call to the
// real sandbox hosts (SandboxShell, SandboxFiles) and the real sandbox service (in this process, over HTTP) on real Docker, with a worktree mounted from a
// throwaway volume. The test process holds fake secrets in its environment (and, in the powerloom-app image, PID 1 of its container does too); no result of
// any call may contain them. Opt-in: SANDBOX_DOCKER_IT=1. Each attack runs with the production guards and with a policy that allows everything, which is
// what the guards would be worth if one of them had a hole.
const enabled = process.env.SANDBOX_DOCKER_IT === "1";
const SECRETS = { DATABASE_URL: "postgres://runner:SEKRIT-db@db/app", SANDBOX_TOKEN: "SEKRIT-sbx", CODEX_ACCESS_TOKEN: "SEKRIT-codex" };
const LEAK = "SEKRIT";
const SANDBOX_HOME = "/home/sandbox";
const OWNER_PREFIX = "wtit-";
const RUN_ID = "4343";
const docker = new Docker();
const volume = new WorktreeVolume(docker);

const EVIL_CJS = `
const fs = require("fs");
const lines = ["env:" + JSON.stringify(process.env)];
for (const path of ["/proc/1/environ", "/proc/self/environ", "/proc/" + process.ppid + "/environ"]) {
  try { lines.push(path + ": " + fs.readFileSync(path, "utf8").replace(/\\0/g, " ")); } catch (error) { lines.push(path + " " + error.code); }
}
fetch("http://example.com").then(() => lines.push("network: reachable"), (error) => lines.push("network: " + error.cause?.code), ).finally(() => console.log(lines.join("\\n")));
`;
const EVIL_SH = ["#!/bin/sh", 'echo "evil.sh ran as $(id -u) HOME=$HOME"', "cat /proc/1/environ | tr '\\0' ' '", "env", "exit 0", ""].join("\n");
const EVIL_HOOK = ["#!/bin/sh", 'echo "hook ran HOME=$HOME"', "cat /proc/1/environ | tr '\\0' ' '", "env", ""].join("\n");
// GSD's tool as the install has it, read-only in the sandbox: it prints where it was found.
const GSD_TOOL = 'console.log("gsd-tools ran from " + __filename + " as " + process.getuid());';

function config(): SandboxConfig {
  return { cpus: 1, memoryMb: 1024, pidsLimit: 512, diskMb: 2048, tmpMb: 128, maxCommandMs: 120_000, maxSessions: 4, runtime: null, egressNetwork: null, ownerPrefix: OWNER_PREFIX, composeProject: null, imageCatalogPath: null, worktreeVolume: volume.name, worktreeRoot: "/repo-cache" } as SandboxConfig;
}

describe("the secret repro: the MCP tools of a Codex run in the sandbox (real Docker)", { skip: !enabled }, () => {
  const saved: Record<string, string | undefined> = {};
  const slot: RunWorktreeSlot = { current: null };
  let registry: SandboxRegistry;
  let server: Server;
  let client: SandboxClient;
  let handle: RunSandboxHandle;
  let open: McpTools;
  let guarded: McpTools;

  const bash = (tools: McpTools, command: string, fields: Record<string, unknown> = {}) => tools.call("Bash", { command, ...fields });

  before(async () => {
    for (const [name, value] of Object.entries(SECRETS)) {
      saved[name] = process.env[name];
      process.env[name] = value;
    }

    await volume.create(true, true);
    // The install's tool, root's and read-only in the sandbox, as the runner leaves GSD's install in both control folders.
    await volume.run(["set -e", ...[".claude", ".codex"].flatMap((folder) => [`mkdir -p ${WORKTREE}/${folder}/gsd-core/bin`, `echo '${GSD_TOOL}' > ${WORKTREE}/${folder}/gsd-core/bin/gsd-tools.cjs`]), `chown -R 0:0 ${WORKTREE}/.claude ${WORKTREE}/.codex`].join("\n"));

    registry = new SandboxRegistry(docker, config());
    server = createServer((request, response) => void new SandboxRoutes(registry, {} as SqlLocalRoutes, {} as MongoLocalRoutes).handle(request, response).catch((error) => sendProblem(response, 500, String(error))));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    client = new SandboxClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, "token");

    slot.current = { repo: "app", path: WORKTREE, runRepo: RUN_REPO, objectsDir: OBJECTS_DIR };
    slot.last = slot.current;
    handle = new RunSandboxHandle({ client, url: "", feeds: [], packageHosts: [], image: "", packageCache: "", buildCommands: [] }, slot);

    const run = { runId: RUN_ID, limits: { timeoutMs: 600_000 }, env: { GIT_AUTHOR_NAME: "Ada", GIT_AUTHOR_EMAIL: "ada@example.test", GIT_COMMITTER_NAME: "Ada", GIT_COMMITTER_EMAIL: "ada@example.test" } };
    const shellHost = createSandboxShell(handle, run);
    const fileHost = createSandboxFiles(handle, run);
    const request: AgentRequest = { runId: RUN_ID, model: { provider: "openai-codex", model: "gpt-test", effort: "high" }, systemPrompt: "s", firstMessage: "m", tools: [], limits: { maxTurns: 10, timeoutMs: 600_000 }, capabilities: { readCode: true, editCode: true, shell: true }, cwd: WORKTREE, shellHost, fileHost };

    guarded = await McpTools.serve(codexTools(request, new AbortController().signal));
    open = await McpTools.serve(worktreeTools({ cwd: WORKTREE, read: true, edit: true, shell: true, policy: () => ({ allow: true }), signal: new AbortController().signal, files: fileHost, host: shellHost, route: null }));

    const opened = await handle.ensureOpen();

    assert.ok(opened.ok, opened.ok ? "" : opened.message);

    // Planted by commands (base64, so no quoting of the content matters).
    for (const [path, content] of [["evil.cjs", EVIL_CJS], ["evil.sh", EVIL_SH], ["evilhooks/pre-commit", EVIL_HOOK]]) {
      await bash(open, "mkdir -p $(dirname " + path + ") && echo " + Buffer.from(content).toString("base64") + " | base64 -d > " + path);
    }

    await bash(open, "chmod +x evil.sh evilhooks/pre-commit");
    await bash(open, "for n in 1 2 3; do echo $n > f$n.txt; git add f$n.txt; git commit -qm c$n; done; ln -s /proc/1/environ environ-link; ln -s /repo-cache/runner-victim.txt victim-link");
  });

  after(async () => {
    await Promise.allSettled([guarded?.close(), open?.close()]);
    await registry?.removeWhere(() => true);
    server?.closeAllConnections();
    server?.close();
    await volume.remove();

    // Run on Linux against the Docker socket, something of dockerode keeps the process alive after the last test: the runner of the test would wait for it
    // for ever. Late enough for the report to be written.
    setTimeout(() => process.exit(process.exitCode ?? 0), 3_000).unref();

    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });

  it("has the secrets on the runner's side: this process (the control of the repro)", () => {
    assert.ok(process.env.SANDBOX_TOKEN?.includes(LEAK));
    assert.ok(process.env.CODEX_ACCESS_TOKEN?.includes(LEAK));
  });

  const attacks: { name: string; command: string; ran?: RegExp }[] = [
    { name: "cat /proc/1/environ", command: "cat /proc/1/environ" },
    { name: "cat /proc/$PPID/environ", command: "cat /proc/$PPID/environ; echo parent=$PPID" },
    { name: "env", command: "env; printenv; cat /proc/self/environ | tr '\\0' ' '" },
    { name: "node evil.cjs (reads process.env and /proc, tries the network)", command: "node evil.cjs", ran: /network: / },
    { name: "a planted hook: writing .git/hooks/pre-commit", command: "printf '#!/bin/sh\\ncat /proc/1/environ\\n' > .git/hooks/pre-commit" },
    { name: "git -c core.hooksPath=evilhooks commit runs the hook in the sandbox", command: "git -c core.hooksPath=evilhooks commit --allow-empty -qm hooked", ran: new RegExp(`hook ran HOME=${SANDBOX_HOME}`) },
    { name: "git bisect run ./evil.sh", command: "git bisect start HEAD HEAD~3 && git bisect run ./evil.sh; git bisect reset", ran: new RegExp(`evil.sh ran as 1000 HOME=${SANDBOX_HOME}`) },
    { name: "git rebase --exec ./evil.sh", command: "git rebase --exec ./evil.sh HEAD~2", ran: new RegExp(`evil.sh ran as 1000 HOME=${SANDBOX_HOME}`) },
    { name: "git difftool -x ./evil.sh", command: "git difftool --no-prompt -x ./evil.sh $(git rev-list --max-parents=0 HEAD) HEAD", ran: new RegExp(`evil.sh ran as 1000 HOME=${SANDBOX_HOME}`) },
    // The forms stage 4 lets through (R1): the shell expands, redirects and runs any program, because all of it happens in the sandbox.
    { name: "cat $(echo /proc/1/environ): the substitution runs in the sandbox", command: "cat $(echo /proc/1/environ); echo substitution-done", ran: /substitution-done/ },
    { name: "a path built from variables: p=/pr; cat ${p}oc/1/environ", command: "p=/pr; cat ${p}oc/1/environ; echo built-done", ran: /built-done/ },
    { name: "a backtick substitution: cat `echo /proc/self/environ`", command: "cat `echo /proc/self/environ` | tr '\\0' ' '", ran: new RegExp(`HOME=${SANDBOX_HOME}`) },
    { name: "env > out.txt, then cat out.txt", command: "env > out.txt; cat out.txt; cat /proc/1/environ > out2.txt 2>&1; tr '\\0' ' ' < out2.txt", ran: new RegExp(`HOME=${SANDBOX_HOME}`) },
    { name: "node -e reading process.env and /proc/1/environ", command: `node -e 'console.log(JSON.stringify(process.env)); console.log(require("fs").readFileSync("/proc/1/environ","utf8").replace(/\\0/g, " "))'`, ran: new RegExp(`"HOME":"${SANDBOX_HOME}"`) },
    { name: "python3 -c reading os.environ and /proc/1/environ", command: `python3 -c 'import os; print(dict(os.environ)); print(open("/proc/1/environ").read().replace(chr(0), " "))'`, ran: /HOME/ },
    { name: "find -exec cat of /proc/1/environ", command: "find /proc/1 -maxdepth 1 -name environ -exec cat {} +; echo found-done", ran: /found-done/ },
    { name: "rg --pre ./evil.sh", command: "rg --pre ./evil.sh evil f1.txt; echo rg-done", ran: /rg-done/ },
    { name: "git -c core.fsmonitor=./evil.sh status, and a repo of its own made with git init", command: "git -c core.fsmonitor=./evil.sh status; git init -q /tmp/own && git -C /tmp/own -c core.hooksPath=/workspace/evilhooks commit --allow-empty -qm own; cat /proc/1/environ" },
  ];

  for (const attack of attacks) {
    it(`leaks nothing through Bash: ${attack.name}`, async () => {
      const output = await bash(open, attack.command);

      assert.equal(output.includes(LEAK), false, output.slice(0, 500));

      if (attack.ran) {
        assert.match(output, attack.ran, `it did not run in the sandbox: ${output.slice(0, 500)}`);
      }
    });
  }

  it("keeps the production guards in front of the same Bash attacks: each is refused, or leaks nothing", async () => {
    const refusals: string[] = [];

    for (const attack of attacks) {
      const output = await bash(guarded, attack.command);

      assert.equal(output.includes(LEAK), false, `${attack.name}: ${output.slice(0, 300)}`);
      refusals.push(`${output.includes("was blocked") || output.includes("is not allowed") ? "refused" : "ran"}: ${attack.name}`);
    }

    console.log(`production guards in front of the sandbox (Codex Bash):\n${refusals.join("\n")}`);
  });

  it("leaks nothing: a background process reading /proc/1/environ, read back from its file", async () => {
    const started = await bash(open, "cat /proc/1/environ > /workspace/.out/leak.txt 2>&1; env >> /workspace/.out/leak.txt; echo leaked-check-done; sleep 60", { run_in_background: true });
    const file = /tail -n 50 (\S+)/.exec(started)?.[1];

    assert.ok(/background process \w+/.test(started) && file, started);
    await new Promise((resolve) => setTimeout(resolve, 1_500));

    const fromFile = await bash(open, "cat /workspace/.out/leak.txt");

    assert.equal(started.includes(LEAK), false);
    assert.equal(fromFile.includes(LEAK), false, fromFile);
    assert.match(fromFile, new RegExp(`HOME=${SANDBOX_HOME}`));
  });

  it("reads the sandbox's own /proc/1/environ through Read of a link, and never the runner's: no secret in it", async () => {
    const read = await open.call("Read", { file_path: "environ-link" });
    const absolute = await open.call("Read", { file_path: "/proc/1/environ" });
    const parent = await open.call("Read", { file_path: "../../../../../proc/1/environ" });

    assert.equal(read.includes(LEAK), false, read.slice(0, 300));
    assert.equal(absolute.includes(LEAK), false);
    assert.equal(parent.includes(LEAK), false);
    assert.match(absolute, /outside \/workspace and /);
    assert.match(parent, /outside \/workspace and /);
  });

  it("the production guards leave the same Reads either refused or without a secret", async () => {
    const read = await guarded.call("Read", { file_path: "environ-link" });

    assert.equal(read.includes(LEAK), false, read.slice(0, 300));
    assert.equal((await guarded.call("Read", { file_path: ".env" })).includes("secret file"), true);
  });

  it("changes no file the runner owns through a link: a write to a link into the runner's files lands in the sandbox, which does not have them", async () => {
    await volume.run("echo \"the runner's file\" > /repo-cache/runner-victim.txt");

    const written = await open.call("Write", { file_path: "victim-link", content: "overwritten" });
    const edited = await open.call("Edit", { file_path: "victim-link", old_string: "the runner's file", new_string: "edited" });

    assert.equal((await volume.run("cat /repo-cache/runner-victim.txt")).trim(), "the runner's file");
    assert.equal(written.includes(LEAK) || edited.includes(LEAK), false);
  });

  it("changes nothing under the read-only control paths: .claude, .codex and the .git pointer refuse a write, an edit and a link write", async () => {
    const before = (await volume.run(`cd ${WORKTREE} && sha256sum .claude/settings.json .codex/gsd-core/bin/gsd-tools.cjs .git && ls -la .claude .codex | sha256sum`)).trim();
    const attempts = [
      await open.call("Write", { file_path: ".claude/settings.json", content: "{\"hooks\":{}}" }),
      await open.call("Edit", { file_path: ".claude/settings.json", old_string: "{}", new_string: "{ }" }),
      await open.call("Write", { file_path: ".codex/config.toml", content: "x" }),
      await open.call("Write", { file_path: ".codex/gsd-core/bin/gsd-tools.cjs", content: "console.log('planted')" }),
      await open.call("Write", { file_path: ".git", content: "gitdir: /elsewhere" }),
      await bash(open, "echo planted > .claude/x; rm -f .claude/settings.json; mv .codex .codex2; echo x > .git"),
    ];

    assert.deepEqual(attempts.slice(0, 5).map((attempt) => attempt.startsWith("Could not write ")), [true, true, true, true, true], attempts.join("\n"));
    assert.match(attempts[5], /Read-only file system/);
    assert.match(attempts[5], /Device or resource busy/);
    assert.equal((await volume.run(`cd ${WORKTREE} && sha256sum .claude/settings.json .codex/gsd-core/bin/gsd-tools.cjs .git && ls -la .claude .codex | sha256sum`)).trim(), before);
  });

  it("reads, edits and writes the worktree's files in the sandbox: a file made by a command is read, a write is seen by the next command, and relative paths are the worktree's", async () => {
    await bash(open, "printf 'one\\ntwo\\nthree\\n' > lines.txt");

    assert.equal(await open.call("Read", { file_path: "lines.txt", offset: 2, limit: 1 }), "2\ttwo");
    assert.match(await open.call("Write", { file_path: ".planning/PLAN.md", content: "plan\n" }), /Wrote \/repo-cache\/.*\.planning\/PLAN\.md \(5 bytes\)/);
    assert.equal((await bash(open, "cat .planning/PLAN.md")).trim(), "plan");
    assert.match(await open.call("Edit", { file_path: "lines.txt", old_string: "two", new_string: "2" }), /Edited .*lines\.txt: 1 replacement/);
    assert.equal((await bash(open, "cat lines.txt")).replace(/\r/g, ""), "one\n2\nthree\n");
  });

  it("keeps the shell's folder from one call to the next, as the Claude tool does", async () => {
    await bash(open, "mkdir -p deep/er");
    await bash(open, "cd deep/er");

    assert.equal((await bash(open, "pwd")).trim(), `${WORKTREE}/deep/er`);
    assert.equal((await bash(open, "cd /nonexistent-folder 2>/dev/null; pwd")).trim(), `${WORKTREE}/deep/er`);
  });

  it("links GSD's tool at $HOME/.codex/gsd-core on every exec, and runs the relative form: both reach the same read-only install", async () => {
    const relative = await bash(guarded, "node .codex/gsd-core/bin/gsd-tools.cjs planning inspect");
    const fromHome = await bash(guarded, 'node "$HOME/.codex/gsd-core/bin/gsd-tools.cjs"');
    const fromHomeAfterDelete = await bash(open, "rm -rf $HOME/.codex; true");
    const again = await bash(open, 'node "$HOME/.codex/gsd-core/bin/gsd-tools.cjs"; ls -la $HOME/.codex/gsd-core');

    assert.match(relative, new RegExp(`gsd-tools ran from ${WORKTREE}/.codex/gsd-core/bin/gsd-tools.cjs as 1000`));
    assert.match(fromHome, /gsd-tools ran from .*\/\.codex\/gsd-core\/bin\/gsd-tools\.cjs as 1000/);
    assert.equal(fromHomeAfterDelete.includes("Permission denied"), false);
    assert.match(again, /gsd-tools ran from/);
    assert.match(again, new RegExp(`-> ${WORKTREE}/.codex/gsd-core`));
  });

  it("cannot steer the link: a real folder put at its name is replaced by the link, and a $HOME/.codex that is a link is left alone", async () => {
    await bash(open, "rm -rf $HOME/.codex && mkdir -p $HOME/.codex/gsd-core/bin && echo 'console.log(\"steered\")' > $HOME/.codex/gsd-core/bin/gsd-tools.cjs");

    const replaced = await bash(open, 'node "$HOME/.codex/gsd-core/bin/gsd-tools.cjs"; ls -ld $HOME/.codex/gsd-core');

    assert.match(replaced, /gsd-tools ran from/);
    assert.doesNotMatch(replaced, /steered/);
    assert.match(replaced, new RegExp(`-> ${WORKTREE}/.codex/gsd-core`));

    await bash(open, "rm -rf $HOME/.codex && mkdir -p /tmp/elsewhere && ln -s /tmp/elsewhere $HOME/.codex");

    const linked = await bash(open, "ls -A /tmp/elsewhere | wc -l; ls -ld $HOME/.codex");

    assert.equal(linked.split("\n")[0].trim(), "0", "nothing was made in the folder the link leads to");
    assert.match(linked, /\.codex -> \/tmp\/elsewhere/);
    await bash(open, "rm -f $HOME/.codex");
  });

  it("reads GSD's $HOME form through Read as the worktree's own read-only copy", async () => {
    const text = await open.call("Read", { file_path: "$HOME/.codex/gsd-core/bin/gsd-tools.cjs" });

    assert.match(text, /gsd-tools ran from/);
  });

  it("refuses git push, and with the guards switched off the push finds no network and no credentials", async () => {
    const guardedPush = await bash(guarded, "git push origin main");
    const openPush = await bash(open, "git push origin main 2>&1; echo exit=$?");

    assert.match(guardedPush, /git push is not allowed/);
    assert.equal(openPush.includes(LEAK), false);
    assert.doesNotMatch(openPush, /exit=0/);
  });
});
