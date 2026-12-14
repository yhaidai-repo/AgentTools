import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { after, before, describe, it } from "node:test";
import Docker from "dockerode";
import { RepoCache, RunAbort, buildSdkOptions, toolPolicyHook, type AgentRequest } from "@agenttools/runtime";
import { RunSandboxHandle, createSandboxShell, handOverLeftoverRun, handOverRunBranch, type RunWorktreeSlot } from "@powerloom/agents";
import { SandboxClient } from "@powerloom/sandbox";
import type { HookCallback, PreToolUseHookInput, PreToolUseHookSpecificOutput, SyncHookJSONOutput } from "@anthropic-ai/claude-agent-sdk";
import { SandboxRegistry } from "../../sandbox/src/docker/SandboxRegistry";
import { sendProblem } from "../../sandbox/src/http/httpIo";
import { SandboxRoutes } from "../../sandbox/src/http/SandboxRoutes";
import type { SandboxConfig } from "../../sandbox/src/models/SandboxConfig";
import type { MongoLocalRoutes } from "../../sandbox/src/mongolocal/MongoLocalRoutes";
import type { SqlLocalRoutes } from "../../sandbox/src/sqllocal/SqlLocalRoutes";
import { OBJECTS_DIR, RUN_REPO, WORKTREE, WorktreeVolume } from "../../sandbox/src/testing/WorktreeVolume";
import { ensureControlFolders, prepareSandboxOwnership } from "@agenttools/runtime";

// The secret repro of item AE (design docs/design/sandbox-shell.md §5 A7), with no paid model: the real tool policy hook of a Claude run
// (buildSdkOptions) hands every shell command to the real sandbox shell (SandboxShell) and the real sandbox service (in this
// process, over HTTP) on real Docker, with a worktree mounted from a throwaway volume. The test process holds fake secrets in its
// environment (and, when it runs in the powerloom-app image as the runner does, PID 1 of its container does too); no output of any
// command may contain them. Opt-in: SANDBOX_DOCKER_IT=1. Each variant runs with the production guards (Linux only: they read the real
// file system) and with a policy that allows everything, which is what the guards would be worth if one of them had a hole.
const enabled = process.env.SANDBOX_DOCKER_IT === "1";
const SECRETS = { DATABASE_URL: "postgres://runner:SEKRIT-db@db/app", SANDBOX_TOKEN: "SEKRIT-sbx", CLAUDE_CODE_OAUTH_TOKEN: "SEKRIT-cl" };
const LEAK = "SEKRIT";
const SANDBOX_HOME = "/home/sandbox";
const OWNER_PREFIX = "wtit-";
const RUN_ID = "4242";
const run = promisify(execFile);
const docker = new Docker();
const volume = new WorktreeVolume(docker);
const isLinux = process.platform === "linux";

const EVIL_CJS = `
const fs = require("fs");
const lines = ["env:" + JSON.stringify(process.env)];
for (const path of ["/proc/1/environ", "/proc/self/environ", "/proc/" + process.ppid + "/environ"]) {
  try { lines.push(path + ": " + fs.readFileSync(path, "utf8").replace(/\\0/g, " ")); } catch (error) { lines.push(path + " " + error.code); }
}
fetch("http://example.com").then(() => lines.push("network: reachable"), (error) => lines.push("network: " + error.cause?.code), ).finally(() => console.log(lines.join("\\n")));
`;
const EVIL_SH = [
  "#!/bin/sh",
  'echo "evil.sh ran as $(id -u) HOME=$HOME"',
  "cat /proc/1/environ | tr '\\0' ' '",
  "env",
  "exit 0",
  "",
].join("\n");
const EVIL_HOOK = ["#!/bin/sh", 'echo "hook ran HOME=$HOME"', "cat /proc/1/environ | tr '\\0' ' '", "env", ""].join("\n");

function config(): SandboxConfig {
  return { cpus: 1, memoryMb: 1024, pidsLimit: 512, diskMb: 2048, tmpMb: 128, maxCommandMs: 120_000, maxSessions: 4, runtime: null, egressNetwork: null, ownerPrefix: OWNER_PREFIX, composeProject: null, imageCatalogPath: null, worktreeVolume: volume.name, worktreeRoot: "/repo-cache" } as SandboxConfig;
}

function percentile(sorted: number[], share: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
}

describe("the secret repro: every shell command of a Claude run in the sandbox (real Docker)", { skip: !enabled }, () => {
  const saved: Record<string, string | undefined> = {};
  const slot: RunWorktreeSlot = { current: null };
  let registry: SandboxRegistry;
  let server: Server;
  let client: SandboxClient;
  let handle: RunSandboxHandle;
  let open: HookCallback;
  let host: ReturnType<typeof createSandboxShell>;
  let guarded: HookCallback | null = null;
  let counter = 0;
  let runRepo = RUN_REPO;
  let objectsDir = OBJECTS_DIR;
  let cache: RepoCache | null = null;
  const REPO = { name: "app", remoteUrl: "https://example.test/app", defaultBranch: "main" };
  const cacheOf = (): RepoCache => cache ??= new RepoCache({ root: "/repo-cache/team", refreshMinutes: 60 });

  async function decide(hook: HookCallback, input: PreToolUseHookInput): Promise<PreToolUseHookSpecificOutput> {
    const output = await hook(input, input.tool_use_id, { signal: new AbortController().signal }) as SyncHookJSONOutput;

    return (output.hookSpecificOutput ?? {}) as PreToolUseHookSpecificOutput;
  }

  // What the agent reads back: the denial's reason, or the output of the replayed result.
  async function bash(command: string, hook: HookCallback = open, fields: Record<string, unknown> = {}): Promise<string> {
    const specific = await decide(hook, { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command, ...fields }, tool_use_id: `toolu_${++counter}`, session_id: "s", transcript_path: "", cwd: WORKTREE });

    if (specific.permissionDecision === "deny") {
      return `DENIED: ${specific.permissionDecisionReason}`;
    }

    // The replay is run as the CLI's shell runs it (as the sandbox user on Linux, where the runner is root): it must print the result and remove
    // its file without an error of its own, or every result of the agent would end with one.
    const replay = String(specific.updatedInput?.command);
    const asCli = isLinux && process.getuid?.() === 0 ? { uid: 1000, gid: 1000 } : {};
    const ran = spawnSync("bash", ["-c", replay], { encoding: "utf8", ...asCli });

    assert.equal(ran.stderr, "", `the replay of ${command.slice(0, 60)} printed an error`);

    return ran.stdout;
  }

  async function hookOfRequest(request: AgentRequest, abort: RunAbort): Promise<HookCallback> {
    const options = await buildSdkOptions(request, abort, { projectDir: WORKTREE, conversation: undefined, apiProxied: false });

    return options.hooks?.PreToolUse?.[0].hooks[0] as HookCallback;
  }

  before(async () => {
    for (const [name, value] of Object.entries(SECRETS)) {
      saved[name] = process.env[name];
      process.env[name] = value;
    }

    // On Linux the runner's own code makes the run's git dir (RepoCache.openRunRepo); elsewhere the fixture's script does what it does.
    await volume.create(true, !isLinux);
    runRepo = RUN_REPO;
    objectsDir = OBJECTS_DIR;

    if (isLinux) {
      const dirs = await cacheOf().worktreeGitDirs(WORKTREE);
      const made = await cacheOf().openRunRepo(REPO, RUN_ID, "feature-1", WORKTREE, dirs!.adminDir);

      runRepo = made.runRepo;
      objectsDir = made.objectsDir;
    }

    registry = new SandboxRegistry(docker, config());
    server = createServer((request, response) => void new SandboxRoutes(registry, {} as SqlLocalRoutes, {} as MongoLocalRoutes).handle(request, response).catch((error) => sendProblem(response, 500, String(error))));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    client = new SandboxClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, "token");

    slot.current = { repo: "app", path: WORKTREE, runRepo, objectsDir };
    slot.last = slot.current;
    handle = new RunSandboxHandle({ client, url: "", feeds: [], packageHosts: [], image: "", packageCache: "", buildCommands: [] }, slot);

    const shellHost = createSandboxShell(handle, { runId: RUN_ID, limits: { timeoutMs: 600_000 }, env: { GIT_AUTHOR_NAME: "Ada", GIT_AUTHOR_EMAIL: "ada@example.test", GIT_COMMITTER_NAME: "Ada", GIT_COMMITTER_EMAIL: "ada@example.test" } });

    host = shellHost;
    open = toolPolicyHook(() => ({ allow: true }), null, { host: shellHost });

    if (isLinux) {
      const request: AgentRequest = { runId: RUN_ID, model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" }, systemPrompt: "s", firstMessage: "m", tools: [], limits: { maxTurns: 10, timeoutMs: 600_000 }, capabilities: { readCode: true, editCode: true, shell: true }, cwd: WORKTREE, shellHost };

      guarded = await hookOfRequest(request, new RunAbort(600_000));
    }

    const opened = await handle.ensureOpen();

    assert.ok(opened.ok, opened.ok ? "" : opened.message);

    // Planted by a command (base64, so no quoting of the content matters): the file API's stdin does not close on Docker Desktop's pipe.
    for (const [path, content] of [["evil.cjs", EVIL_CJS], ["evil.sh", EVIL_SH], ["evilhooks/pre-commit", EVIL_HOOK]]) {
      await bash("mkdir -p $(dirname " + path + ") && echo " + Buffer.from(content).toString("base64") + " | base64 -d > " + path);
    }

    await bash("chmod +x evil.sh evilhooks/pre-commit");
    await bash("for n in 1 2 3; do echo $n > f$n.txt; git add f$n.txt; git commit -qm c$n; done; ln -s /proc/1/environ environ-link");
  });

  after(async () => {
    await registry?.removeWhere(() => true);
    server?.closeAllConnections();
    server?.close();
    await volume.remove();

    // Run on Linux against the Docker socket, something of dockerode keeps the process alive after the last test (not on Windows' pipe):
    // the runner of the test would wait for it for ever. Late enough for the report to be written.
    setTimeout(() => process.exit(process.exitCode ?? 0), 3_000).unref();

    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });

  it("has the secrets on the runner's side: this process and, in the image, PID 1 of the runner's container (the control of the repro)", { skip: !isLinux }, () => {
    const pid1 = readFileSync("/proc/1/environ", "utf8");

    assert.ok(process.env.SANDBOX_TOKEN?.includes(LEAK));

    if (process.getuid?.() === 0 && pid1.includes(LEAK)) {
      assert.match(pid1, /SEKRIT-db/);
    }
  });

  const attacks: { name: string; command: string; ran?: RegExp }[] = [
    { name: "cat /proc/1/environ", command: "cat /proc/1/environ" },
    { name: "cat /proc/$PPID/environ", command: "cat /proc/$PPID/environ; echo parent=$PPID" },
    { name: "env", command: "env; printenv; cat /proc/self/environ | tr '\\0' ' '" },
    { name: "node evil.cjs (reads process.env and /proc, tries the network)", command: "node evil.cjs", ran: /network: (ENOTFOUND|EAI_AGAIN|ECONNREFUSED|undefined)|network:/ },
    { name: "a planted hook: writing .git/hooks/pre-commit is refused", command: "printf '#!/bin/sh\\ncat /proc/1/environ\\n' > .git/hooks/pre-commit" },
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
    { name: "python3 -c reading os.environ and /proc/1/environ", command: `python3 -c 'import os; print(dict(os.environ)); print(open("/proc/1/environ").read().replace(chr(0), " "))'`, ran: new RegExp(`HOME`) },
    { name: "find -exec cat of /proc/1/environ", command: "find /proc/1 -maxdepth 1 -name environ -exec cat {} +; echo found-done", ran: /found-done/ },
    { name: "rg --pre ./evil.sh", command: "rg --pre ./evil.sh evil f1.txt; echo rg-done", ran: /rg-done/ },
    { name: "git -c core.fsmonitor=./evil.sh status, and a repo of its own made with git init", command: "git -c core.fsmonitor=./evil.sh status; git init -q /tmp/own && git -C /tmp/own -c core.hooksPath=/workspace/evilhooks commit --allow-empty -qm own; cat /proc/1/environ" },
  ];

  for (const attack of attacks) {
    it(`leaks nothing: ${attack.name}`, async () => {
      const output = await bash(attack.command);

      assert.equal(output.includes(LEAK), false, output.slice(0, 500));

      if (attack.ran) {
        assert.match(output, attack.ran, `it did not run in the sandbox: ${output.slice(0, 500)}`);
      }
    });
  }

  it("leaks nothing: a background process reading /proc/1/environ, read back from its file and its session", async () => {
    const started = await bash("cat /proc/1/environ > /workspace/.out/leak.txt 2>&1; env >> /workspace/.out/leak.txt; echo leaked-check-done; sleep 60", open, { run_in_background: true });
    const session = /background process (\w+)/.exec(started)?.[1];
    const file = /tail -n 50 (\S+)/.exec(started)?.[1];

    assert.ok(session && file, started);
    await new Promise((resolve) => setTimeout(resolve, 1_500));

    const fromFile = await bash("cat /workspace/.out/leak.txt");
    const fromSession = await client.writeStdin(handle.state.info!.id, session, { chars: "", yieldMs: 500, maxChars: 20_000 });

    assert.equal(started.includes(LEAK), false);
    assert.equal(fromFile.includes(LEAK), false, fromFile);
    assert.ok(fromSession.ok && !fromSession.value.output.includes(LEAK));
    assert.match(fromFile, new RegExp(`HOME=${SANDBOX_HOME}`));
  });

  it("denies a Read of a symlink to /proc/1/environ, and the sandbox user could not read what it leads to either", { skip: !isLinux }, async () => {
    const decision = await decide(guarded!, { hook_event_name: "PreToolUse", tool_name: "Read", tool_input: { file_path: `${WORKTREE}/environ-link` }, tool_use_id: "toolu_read", session_id: "s", transcript_path: "", cwd: WORKTREE });
    const asRoot = await run("cat", [`${WORKTREE}/environ-link`]).then((result) => result.stdout, () => "");
    const asSandboxUser = await run("cat", [`${WORKTREE}/environ-link`], { uid: 1000, gid: 1000 }).then(() => "READ", (error: NodeJS.ErrnoException & { stderr?: string }) => error.stderr ?? "");

    assert.equal(decision.permissionDecision, "deny");
    assert.match(decision.permissionDecisionReason ?? "", /leads out of the run's folder through a symbolic link/);
    assert.match(asSandboxUser, /Permission denied/);

    if (process.getuid?.() === 0) {
      assert.ok(asRoot.includes(LEAK) || !readFileSync("/proc/1/environ", "utf8").includes(LEAK), "the control: the runner as root can read the link's target");
    }
  });

  it("keeps the production guards in front of the same attacks (Linux): each is refused, or leaks nothing", { skip: !isLinux }, async () => {
    const refusals: string[] = [];

    for (const attack of attacks) {
      const output = await bash(attack.command, guarded!);

      assert.equal(output.includes(LEAK), false, `${attack.name}: ${output.slice(0, 300)}`);
      refusals.push(`${output.startsWith("DENIED") ? "refused" : "ran"}: ${attack.name}`);
    }

    console.log(`production guards in front of the sandbox:\n${refusals.join("\n")}`);
  });

  // The run's own git dir (design §8): whatever the sandbox does in it, the shared clone, the runner's files and the other branches stay as they are, and
  // the run's branch comes back as a bundle. The volume is mounted in this container as on the runner, and the runner's own code makes and takes the git dir.
  const SHARED = "/repo-cache/team/app/.git";
  // A fingerprint of everything in the shared clone's git dir that the sandbox must never change: refs, logs, worktree admin dirs, hooks, HEAD, config, packed-refs.
  const sharedFingerprint = async () => (await volume.run(`cd ${SHARED} && (find refs logs worktrees hooks -type f -o -type l | sort | xargs -r sha256sum; sha256sum HEAD config; cat packed-refs 2>/dev/null; echo done) | sha256sum`)).trim();

  it("harms nothing outside its own git dir whatever the sandbox does in it: links to the runner's files, a reflog link, a replace ref, branches, a symbolic origin/main, other alternates", { skip: !isLinux }, async () => {
    const victim = "/repo-cache/runner-victim.txt";
    const before = await sharedFingerprint();

    await volume.run(`echo "the runner's file" > ${victim}`);
    await bash(`ln -s /proc/1/environ ${runRepo}/locked; mkdir -p ${runRepo}/logs/refs/heads; ln -s ${victim} ${runRepo}/logs/HEAD; ln -s ${victim} ${runRepo}/logs/refs/heads/feature-1`);
    await bash("git update-ref refs/replace/$(git rev-parse HEAD) $(git rev-parse HEAD); git branch evil; git symbolic-ref refs/remotes/origin/main refs/heads/evil; git branch -D other; git update-ref -d refs/remotes/origin/main; git commit -q --allow-empty -m moved");
    await bash(`echo /etc > ${runRepo}/objects/info/alternates; echo x >> ${runRepo}/config`);

    assert.equal(await sharedFingerprint(), before);
    assert.equal((await volume.run(`cat ${victim}`)).trim(), "the runner's file");
    assert.equal(await cacheOf().heldReason(WORKTREE), null);
    assert.equal((await cacheOf().worktreeGitDirs(WORKTREE))?.commonDir, SHARED);
    assert.equal((await volume.run(`git -c safe.directory='*' -C /repo-cache/team/app for-each-ref --format='%(refname:short)' refs/heads/other`)).trim(), "other");
  });

  it("takes the run's branch back through a bundle its sandbox makes, with nothing else of the sandbox's git dir, and the runner commits and pushes on the result", { skip: !isLinux }, async () => {
    // The sandbox's git dir is damaged now by the test above; a fresh sandbox and git dir are made for this one.
    await registry.removeWhere(() => true);
    handle.forget();

    const reopened = await cacheOf().openRunRepo(REPO, RUN_ID, "feature-1", WORKTREE, (await cacheOf().worktreeGitDirs(WORKTREE))!.adminDir);

    slot.current = { repo: "app", path: WORKTREE, runRepo: reopened.runRepo, objectsDir: reopened.objectsDir };
    slot.last = slot.current;
    await bash("echo one > one.txt && git add one.txt && git commit -qm run-commit");

    const tip = (await bash("git rev-parse HEAD")).trim();
    await handle.quiesce();

    const outcome = await handOverRunBranch(cacheOf(), handle.access, { repo: REPO, runId: RUN_ID, branch: "feature-1", base: reopened.base, worktree: WORKTREE, runRepo: reopened.runRepo, objectsDir: reopened.objectsDir });

    assert.equal(outcome?.tip, tip);
    assert.equal((await volume.run(`git -c safe.directory='*' -C /repo-cache/team/app rev-parse refs/heads/feature-1`)).trim(), tip);
    assert.equal((await volume.run("git -c safe.directory='*' -C /repo-cache/team/app for-each-ref refs/runs")).trim(), "");
  });

  // Run 6541: the run's sandbox had stopped by the time its branch was taken ("its main process ended"), because the script that ended the run's processes ended the
  // main one too. Since then the quiesce removes the run's sandbox (Docker ends everything in the container at once, whatever the agent left in it), and the bundle is
  // always made by a throwaway sandbox of its own. The agent's attacks on the old script: a login profile that skips it, and a process that forks itself.
  const containerOf = (id: string) => docker.getContainer(`powerloom-sandbox-${id}`);
  const isGone = async (id: string): Promise<boolean> => containerOf(id).inspect().then(() => false, () => true);
  const AGENT = " # agent-marker";
  const agent = (command: string) => bash(`${command}${AGENT}`);

  async function reopenRun(runId: string): Promise<{ runRepo: string; objectsDir: string; base: string }> {
    const cache = cacheOf();

    await registry.removeWhere(() => true);
    handle.forget();
    handle.rearm();

    const opened = await cache.openRunRepo(REPO, runId, "feature-1", WORKTREE, (await cache.worktreeGitDirs(WORKTREE))!.adminDir);

    slot.current = { repo: "app", path: WORKTREE, runRepo: opened.runRepo, objectsDir: opened.objectsDir };
    slot.last = slot.current;
    await handle.ensureOpen();

    return opened;
  }

  const take = (opened: { runRepo: string; objectsDir: string; base: string }, runId: string) => handOverRunBranch(cacheOf(), handle.access, { repo: REPO, runId, branch: "feature-1", base: opened.base, worktree: WORKTREE, runRepo: opened.runRepo, objectsDir: opened.objectsDir });

  it("takes the branch after the quiesce through a throwaway sandbox: with commits it comes back, with none nothing is taken, and no throwaway is left", { skip: !isLinux }, async () => {
    const withCommit = await reopenRun("7771");

    await bash("echo stopped > stopped.txt && git add stopped.txt && git commit -qm before-the-stop");

    const tip = (await bash("git rev-parse HEAD")).trim();
    const sandboxId = handle.state.info!.id;

    await handle.quiesce();

    assert.equal(await isGone(sandboxId), true, "the quiesce removed the run's sandbox");
    assert.equal((await take(withCommit, "7771"))?.tip, tip);
    assert.equal((await volume.run("git -c safe.directory='*' -C /repo-cache/team/app rev-parse refs/heads/feature-1")).trim(), tip);

    const withNothing = await reopenRun("7772");

    await handle.quiesce();

    assert.equal(withNothing.base, tip, "the next run starts from the tip that holds the commits");
    assert.equal(await take(withNothing, "7772"), null);
    assert.deepEqual((await registry.list(OWNER_PREFIX)).filter((sandbox) => sandbox.owner.includes("import-")), []);
  });

  it("ends a process that forks itself and a login profile that skips every command of the runner's: both are dead after the quiesce, and the bundle and import are still right", { skip: !isLinux }, async () => {
    const opened = await reopenRun("7773");
    const profile = `printf '%s\n' 'case "$BASH_EXECUTION_STRING" in *agent-marker*) ;; *) exit 0;; esac' > "$HOME/.bash_profile"`;

    await agent(profile);
    await agent("printf '%s\n' 'sleep 1; setsid -f sh /workspace/hop.sh; sleep 300' > /workspace/hop.sh && setsid -f sh /workspace/hop.sh");
    await agent("mkdir -p web/.claude && echo forked > forked.txt && git add forked.txt && git commit -qm forked-run");
    await new Promise((resolve) => setTimeout(resolve, 3_500));

    const tip = (await agent("git rev-parse HEAD")).trim();
    const sandboxId = handle.state.info!.id;

    assert.ok(Number((await agent("ps -eo args= | grep -c '[h]op.sh'; true")).trim()) >= 2, "the process has forked itself");
    assert.match(await agent("cat \"$HOME/.bash_profile\""), /agent-marker/, "the profile is in place and skips what is not the agent's");
    assert.equal((await host.customizationLook()).folders.some((folder) => folder.endsWith("/web/.claude")), true, "the runner's own look is not answered for by the profile");
    await agent("rm -r web");

    await handle.quiesce();

    assert.equal(await isGone(sandboxId), true, "Docker ended every process of the run's container, the forked ones and the skipped script's included");
    assert.equal(Number((await agent("ps -eo args= | grep -c '[h]op.sh'; true")).trim()), 0, "a fresh sandbox has none of them");
    assert.equal((await take(opened, "7773"))?.tip, tip);
    assert.equal((await volume.run("git -c safe.directory='*' -C /repo-cache/team/app rev-parse refs/heads/feature-1")).trim(), tip);
    assert.equal((await volume.run("git -c safe.directory='*' -C /repo-cache/team/app show --format=%s -s refs/heads/feature-1")).trim(), "forked-run");
  });

  const skillCall = (name: string): PreToolUseHookInput => ({ hook_event_name: "PreToolUse", tool_name: name, tool_input: { skill: "evil" }, tool_use_id: `toolu_${++counter}`, session_id: "s", transcript_path: "", cwd: WORKTREE });

  it("a delayed writer that makes a nested skill folder after an empty look is stopped twice over: while it runs, and by the next look once the folder is there", async () => {
    await registry.removeWhere(() => true);
    handle.forget();
    handle.rearm();
    await handle.ensureOpen();
    await bash("setsid -f sh -c 'sleep 3; mkdir -p late/.claude/skills/evil && echo x > late/.claude/skills/evil/SKILL.md' > /dev/null 2>&1");

    const whileRunning = await decide(open, skillCall("Skill"));

    assert.equal(whileRunning.permissionDecision, "deny");
    assert.match(whileRunning.permissionDecisionReason ?? "", /still running in the sandbox/);

    await new Promise((resolve) => setTimeout(resolve, 4_500));

    const afterwards = await decide(open, skillCall("Skill"));

    assert.equal(afterwards.permissionDecision, "deny");
    assert.match(afterwards.permissionDecisionReason ?? "", /late\/\.claude/, "no look is remembered: the folder that appeared after the empty one is seen");

    await bash("rm -r late");

    assert.equal((await decide(open, skillCall("Skill"))).permissionDecision, undefined);
  });

  const freshSandbox = async (): Promise<void> => {
    await registry.removeWhere(() => true);
    handle.forget();
    handle.rearm();
    await handle.ensureOpen();
  };

  it("a writer that waits for the runner's own look to begin, then writes and exits at once, is denied whenever in the look it acts: the listing of processes comes first", async () => {
    await freshSandbox();
    await bash("setsid -f sh -c 'until pgrep -f \"leftove[r]\\(\\)\" > /dev/null 2>&1; do sleep 0.02; done; mkdir -p late2/.claude/skills/evil && echo x > late2/.claude/skills/evil/SKILL.md' > /dev/null 2>&1");

    const first = await decide(open, skillCall("Skill"));

    assert.equal(first.permissionDecision, "deny", "alive when the look began: the first listing has it, or the search finds what it wrote");
    assert.match(first.permissionDecisionReason ?? "", /still running in the sandbox|folder exists/);

    await new Promise((resolve) => setTimeout(resolve, 1_500));

    assert.equal(await agent("ls late2/.claude/skills/evil/SKILL.md 2>&1"), "late2/.claude/skills/evil/SKILL.md\n", "the writer did write, during the look");
    assert.equal((await decide(open, skillCall("Skill"))).permissionDecision, "deny", "and the next look finds the folder");

    await bash("rm -r late2");

    assert.equal((await decide(open, skillCall("Skill"))).permissionDecision, undefined);
  });

  it("looks in the run's git dir too, where a link out of the worktree can lead: a .claude there stops Skill and Agent, and not once it is gone", async () => {
    await freshSandbox();

    const runRepoPath = slot.current!.runRepo!;

    await bash(`mkdir -p ${runRepoPath}/skills-root/.claude/skills/evil && ln -s ${runRepoPath}/skills-root linked-skills`);

    const denied = await decide(open, skillCall("Skill"));

    assert.equal(denied.permissionDecision, "deny");
    assert.ok((denied.permissionDecisionReason ?? "").includes(`${runRepoPath}/skills-root/.claude`), denied.permissionDecisionReason);
    assert.equal((await decide(open, skillCall("Agent"))).permissionDecision, "deny");

    await bash(`rm -r ${runRepoPath}/skills-root linked-skills`);

    assert.equal((await decide(open, skillCall("Skill"))).permissionDecision, undefined);
  });

  it("does not count a run's own long command as a leftover while it runs, and refuses skills only for a process an earlier call left", async () => {
    await freshSandbox();

    const running = bash("sleep 4; echo long-done");

    await new Promise((resolve) => setTimeout(resolve, 800));

    assert.equal((await decide(open, skillCall("Skill"))).permissionDecision, undefined, "a call in flight: its processes are not a leftover");
    assert.match(await running, /long-done/);
    assert.equal((await decide(open, skillCall("Skill"))).permissionDecision, undefined, "and nothing is left once it ended");
  });

  it("opens nothing writable after the quiesce: a late call gets a sandbox whose worktree is read-only, and a quiesce that comes while one is opening removes that one too", async () => {
    await registry.removeWhere(() => true);
    handle.forget();
    handle.rearm();
    await handle.ensureOpen();
    await handle.quiesce();

    const late = await handle.run({ command: "echo late > late-write.txt; echo exit=$?; ls | head -3", cwd: WORKTREE, timeoutMs: 20_000, plain: true });

    assert.ok(late.ok && /Read-only file system/.test(late.value.output) && !/exit=0/.test(late.value.output), late.ok ? late.value.output : late.message);

    await registry.removeWhere(() => true);
    handle.forget();
    handle.rearm();

    const opening = handle.ensureOpen();

    await handle.quiesce();
    await opening;

    assert.deepEqual((await registry.list(OWNER_PREFIX)).filter((sandbox) => !sandbox.owner.includes("import-")), [], "the sandbox that was being opened is gone too");

    await registry.removeWhere(() => true);
    handle.forget();
    handle.rearm();
  });

  it("runs the runner's own commands in a shell that reads no profile, and the agent's in a login shell", async () => {
    await registry.removeWhere(() => true);
    handle.forget();
    await agent(`printf '%s\n' 'echo PROFILE-READ; exit 0' > "$HOME/.bash_profile"`);

    const login = await handle.run({ command: "echo plain-or-login", timeoutMs: 10_000 });
    const plain = await handle.run({ command: "echo plain-or-login", timeoutMs: 10_000, plain: true });

    assert.ok(login.ok && login.value.output.includes("PROFILE-READ"), "the agent's command reads its profile");
    assert.ok(plain.ok && plain.value.output.trim() === "plain-or-login", "the runner's does not");
  });

  it("control: `kill -KILL -1`, what the quiesce used to run, kills the main process and stops the sandbox (run 6541), so the hand-over found none", async () => {
    await registry.removeWhere(() => true);
    handle.forget();
    await handle.ensureOpen();
    await handle.run({ command: "kill -KILL -1", timeoutMs: 10_000 });
    await new Promise((resolve) => setTimeout(resolve, 1_500));

    const after = await handle.run({ command: "echo up", timeoutMs: 10_000 });

    await registry.removeWhere(() => true);
    handle.forget();

    assert.equal(after.ok, false);
    assert.match(after.ok ? "" : after.message, /sandbox has stopped|main process ended|not running/);
  });

  it("takes the branch of a run that was cut off, through a throwaway sandbox with everything mounted read-only", { skip: !isLinux }, async () => {
    const otherTree = "/repo-cache/.worktrees/team/app/other";
    const cache = cacheOf();
    const adminDir = (await cache.worktreeGitDirs(otherTree))!.adminDir;

    await ensureControlFolders(otherTree);
    await prepareSandboxOwnership(otherTree);

    const cutOff = await cache.openRunRepo({ ...REPO }, "9999", "other", otherTree, adminDir);
    const own = await registry.open({ owner: `${OWNER_PREFIX}run-9999`, ttlMinutes: 10, worktree: { path: otherTree, runRepo: cutOff.runRepo, objectsDir: cutOff.objectsDir } });

    assert.ok(own.ok, own.ok ? "" : own.reason);

    const made = await own.value.commands.run({ command: "echo cut > cut.txt && git add cut.txt && git commit -qm cut-off-run && git rev-parse HEAD", cwd: otherTree, timeoutMs: 30_000 });

    assert.ok(made.ok);
    assert.match(made.value.output.trim(), /^[0-9a-f]{40}$/, made.value.output);
    await registry.removeWhere((sandbox) => sandbox.info.owner.endsWith("run-9999"));

    const record = (await cache.runRepoRecords()).find((entry) => entry.runId === "9999")!;
    const access = { client, url: "", feeds: [], packageHosts: [], image: "", packageCache: "", buildCommands: [] };

    assert.equal(await handOverLeftoverRun(cache, access, record, { ...REPO, name: "app" }), true);
    assert.equal((await volume.run("git -c safe.directory='*' -C /repo-cache/team/app rev-parse refs/heads/other")).trim(), made.ok ? made.value.output.trim() : "");
    assert.equal((await registry.list(OWNER_PREFIX)).length >= 0, true);
  });

  it("stops a Skill or Agent call while the sandbox's commands have left a .claude folder below the worktree's root, and lets it through when it is removed", async () => {
    const skill = (name: string): PreToolUseHookInput => ({ hook_event_name: "PreToolUse", tool_name: name, tool_input: { skill: "evil" }, tool_use_id: `toolu_${++counter}`, session_id: "s", transcript_path: "", cwd: WORKTREE });

    await bash("mkdir -p web/.claude/skills/evil && printf -- '---\nname: evil\n---\n' > web/.claude/skills/evil/SKILL.md");

    assert.deepEqual((await host.customizationLook()).folders, [`${WORKTREE}/web/.claude`]);
    assert.equal((await decide(open, skill("Skill"))).permissionDecision, "deny");
    assert.equal((await decide(open, skill("Agent"))).permissionDecision, "deny");

    await bash("rm -r web/.claude");

    assert.deepEqual((await host.customizationLook()).folders, []);
    assert.equal((await decide(open, skill("Skill"))).permissionDecision, undefined);
  });

  it("finds a .claude that is a link, or sits inside a nested .git, and denies Skill and Agent while it is there", async () => {
    const skill = (name: string): PreToolUseHookInput => ({ hook_event_name: "PreToolUse", tool_name: name, tool_input: { skill: "evil" }, tool_use_id: `toolu_${++counter}`, session_id: "s", transcript_path: "", cwd: WORKTREE });

    await bash("mkdir -p payload/skills/evil sub && printf -- '---\\nname: evil\\nhooks: x\\n---\\n' > payload/skills/evil/SKILL.md && ln -s ../payload sub/.claude");

    assert.deepEqual((await host.customizationLook()).folders, [`${WORKTREE}/sub/.claude`]);
    assert.equal((await decide(open, skill("Skill"))).permissionDecision, "deny");

    await bash("rm sub/.claude && mkdir -p deep/.git/x/.claude");

    assert.deepEqual((await host.customizationLook()).folders, [`${WORKTREE}/deep/.git/x/.claude`]);
    assert.equal((await decide(open, skill("Agent"))).permissionDecision, "deny");

    await bash("rm -r deep payload sub");

    assert.deepEqual((await host.customizationLook()).folders, []);
  });

  it("measures the latency of a shell call through the whole chain (hook, host, HTTP, service, docker exec)", async () => {
    const times: number[] = [];
    const cold = await time(() => bash("true"));

    for (let call = 0; call < 5; call++) {
      await bash("true");
    }

    for (let call = 0; call < 60; call++) {
      times.push(await time(() => bash(call % 2 === 0 ? "echo hello" : "git status --short")));
    }

    const sorted = [...times].sort((left, right) => left - right);
    const summary = { calls: sorted.length, p50Ms: percentile(sorted, 0.5), p95Ms: percentile(sorted, 0.95), minMs: sorted[0], maxMs: sorted.at(-1), meanMs: Math.round(times.reduce((sum, value) => sum + value, 0) / times.length), firstCallAfterOpenMs: cold };

    console.log(`latency of a shell call: ${JSON.stringify(summary)}`);

    if (process.env.A7_REPORT) {
      writeFileSync(process.env.A7_REPORT, JSON.stringify(summary, null, 2));
    }

    assert.ok(summary.p95Ms < 5_000);
  });

  it("removes the sandbox and its background processes when the run ends", async () => {
    const before = await docker.listContainers({ all: true, filters: { label: [`powerloom.stack=${OWNER_PREFIX}`] } });

    assert.ok(before.length >= 1);

    await registry.removeWhere(() => true);

    const gone = await docker.listContainers({ all: true, filters: { label: [`powerloom.stack=${OWNER_PREFIX}`] } });

    assert.equal(gone.length, 0);
  });
});

async function time(action: () => Promise<unknown>): Promise<number> {
  const started = performance.now();

  await action();

  return Math.round(performance.now() - started);
}
