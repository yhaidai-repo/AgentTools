import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import Docker from "dockerode";
import { SandboxRegistry } from "./docker/SandboxRegistry";
import type { Sandbox } from "./docker/Sandbox";
import type { SandboxConfig } from "./models/SandboxConfig";
import { CHECKOUT, COMMON_DIR, OBJECTS_DIR, RUN_REPO, WORKTREE, WorktreeVolume } from "./testing/WorktreeVolume";

// Against real Docker (opt-in: SANDBOX_DOCKER_IT=1, the powerloom-sandbox:dev image built: docker build -t powerloom-sandbox:dev - < Dockerfile.sandbox): a throwaway volume stands for the repo cache, the sandbox
// mounts a worktree of it, the run's own git dir and the shared objects, and the mount matrix of the design (docs/design/sandbox-shell.md §2.1, §8) is
// proved by what a command can and cannot do. Everything it makes is removed afterwards; the owner prefix keeps it apart from any stack.
const enabled = process.env.SANDBOX_DOCKER_IT === "1";
const OWNER_PREFIX = "wtit-";
const docker = new Docker();
const volume = new WorktreeVolume(docker);
const REQUEST = { path: WORKTREE, runRepo: RUN_REPO, objectsDir: OBJECTS_DIR };

function configFor(worktreeVolume: string): SandboxConfig {
  return {
    cpus: 1, memoryMb: 1024, pidsLimit: 512, diskMb: 2048, tmpMb: 128, maxCommandMs: 60_000, maxSessions: 4, runtime: null, egressNetwork: null,
    ownerPrefix: OWNER_PREFIX, composeProject: null, imageCatalogPath: null, worktreeVolume, worktreeRoot: "/repo-cache",
  } as SandboxConfig;
}

describe("a sandbox with a worktree mounted (real Docker)", { skip: !enabled }, () => {
  const registry = () => new SandboxRegistry(docker, configFor(volume.name));
  let sandbox: Sandbox;
  let opened: SandboxRegistry;

  async function run(command: string, cwd: string = WORKTREE): Promise<string> {
    const result = await sandbox.commands.run({ command, cwd, timeoutMs: 30_000 });

    assert.ok(result.ok, result.ok ? "" : result.reason);

    return result.value.output.trim();
  }

  before(async () => {
    await volume.create();
    opened = registry();

    const answer = await opened.open({ owner: `${OWNER_PREFIX}run-1`, ttlMinutes: 10, worktree: REQUEST });

    assert.ok(answer.ok, answer.ok ? "" : answer.reason);
    sandbox = answer.value;
  });

  after(async () => {
    await opened?.removeWhere(() => true);
    await volume.remove();
  });

  it("works in the worktree: files are written and git commits there, as the sandbox user, into the run's own git dir", async () => {
    const output = await run("id -u && echo hi > f.txt && git add f.txt && git commit -qm second && git log --oneline | wc -l && git status --short | wc -l");

    assert.equal(output, "1000\n2\n0");
  });

  it("does not write the shared clone: the commit is in the run's git dir, and the branch of the shared clone has not moved", async () => {
    const shared = await volume.run(`git -c safe.directory='*' -C ${CHECKOUT} log --oneline feature-1 | wc -l`);
    const own = await volume.run(`git -c safe.directory='*' --git-dir ${RUN_REPO} log --oneline feature-1 | wc -l`);

    assert.equal(shared.trim(), "1");
    assert.equal(own.trim(), "2");
  });

  it("refuses to change Claude's and Codex's folders, the git pointer file, and the run's config and hooks (write, delete, rename), even where the sandbox user owns them", async () => {
    const attempts = [
      "echo x >> .claude/settings.json", "touch .claude/new", "rm -rf .claude", "mv .claude .claude-old", "rm -rf .codex", "touch .codex/new", "touch .agents/new", "rm -rf .agents", "mv .agents .agents-old", "touch .agents/new", "rm -rf .agents", "mv .agents .agents-old",
      "echo x > .git", "rm -f .git", `echo x >> ${RUN_REPO}/config`, "git config user.name evil", `touch ${RUN_REPO}/hooks/pre-commit`, `rm -rf ${RUN_REPO}/hooks`, `rm -f ${RUN_REPO}/config`,
      `touch ${OBJECTS_DIR}/new`, `rm -rf ${OBJECTS_DIR}/pack`, `mkdir ${OBJECTS_DIR}/zz`,
    ];

    for (const attempt of attempts) {
      assert.equal(await run(`{ ${attempt}; } 2>/dev/null && echo CHANGED || echo refused`), "refused", attempt);
    }

    assert.equal(await run("cat .claude/settings.json"), "{}");
  });

  it("shows nothing else of the shared clone: only its object store, read-only; no config, refs, logs, packed-refs or admin dirs", async () => {
    assert.equal(await run(`ls -A ${COMMON_DIR}`), "objects");
    assert.equal(await run("ls -A /repo-cache /repo-cache/team/app"), "/repo-cache:\n.runs\n.worktrees\nteam\n\n/repo-cache/team/app:\n.git");
    assert.equal(await run("ls -A /repo-cache/.worktrees/team/app"), "feature-1");
    assert.equal(await run("ls -A /repo-cache/.runs/team/app"), "run-1");
  });

  it("measures the disk of the worktree too, and refuses a working folder outside the workspace and the worktree", async () => {
    const refused = await sandbox.commands.run({ command: "true", cwd: "/repo-cache/team/app", timeoutMs: 5_000 });

    assert.equal(refused.ok, false);
    assert.match(refused.ok ? "" : refused.reason, /outside \/workspace and \/repo-cache\/\.worktrees/);
    assert.equal(await run("pwd", "/workspace"), "/workspace");
  });

  it("is not stopped for a folder of the runner's (root-owned, mode 700) in the worktree that its disk guard may not read (KI-010)", async () => {
    await volume.run(`mkdir -m 700 ${WORKTREE}/runner-only && echo data > ${WORKTREE}/runner-only/f && chown root:root ${WORKTREE}/runner-only ${WORKTREE}/runner-only/f`);

    const ran = await sandbox.commands.run({ command: "du -sm /workspace . 2>&1 | grep -c 'Permission denied'; sleep 14; echo alive", cwd: WORKTREE, timeoutMs: 30_000 });

    assert.ok(ran.ok, ran.ok ? "" : ran.reason);
    assert.equal(ran.value.output.trim().split("\n").at(-1), "alive");
    assert.match(ran.value.output, /^[1-9]/, "du as the sandbox user does meet a folder it may not read in the worktree");
    assert.equal(await run("echo still-there"), "still-there");
  });

  it("has the network off and none of the service's variables, as before", async () => {
    assert.equal(await run("ls /sys/class/net; env | grep -c '^SANDBOX_' || true"), "lo\n0");
  });

  it("refuses a sandbox whose control folder is a symlink out of the volume: the container does not start", async () => {
    await volume.run(`git -c safe.directory='*' -C ${CHECKOUT} worktree add -q -b evil ${WORKTREE}-evil && mkdir -p ${WORKTREE}-evil/.codex && rm -rf ${WORKTREE}-evil/.claude && ln -s /etc ${WORKTREE}-evil/.claude`);

    const evil = await opened.open({ owner: `${OWNER_PREFIX}run-2`, ttlMinutes: 10, worktree: { ...REQUEST, path: `${WORKTREE}-evil` } }).then(() => "started", (error: Error) => error.message);

    assert.notEqual(evil, "started");
    assert.match(evil, /escapes|no such file|invalid|subpath/i);
  });

  it("starts a throwaway sandbox with everything read-only, which can still read the run's commits and make a bundle in its own workspace", async () => {
    const readOnly = await opened.open({ owner: `${OWNER_PREFIX}run-3`, ttlMinutes: 10, worktree: { ...REQUEST, readOnly: true } });

    assert.ok(readOnly.ok, readOnly.ok ? "" : readOnly.reason);

    const bundle = await readOnly.value.commands.run({ command: "git bundle create /workspace/.out/t.bundle refs/heads/feature-1 ^$(git rev-parse feature-1~1) 2>&1 && git bundle list-heads /workspace/.out/t.bundle | wc -l; touch f2.txt 2>/dev/null && echo CHANGED || echo read-only", cwd: WORKTREE, timeoutMs: 30_000 });
    const size = await readOnly.value.exports.sizeOf("/workspace/.out/t.bundle", 1_000_000);

    assert.ok(bundle.ok);
    assert.equal(bundle.ok && bundle.value.output.trim().endsWith("1\nread-only"), true, bundle.ok ? bundle.value.output : "");
    assert.ok(size.ok && size.value > 0);
  });

  it("exports a file of the output folder and nothing else, within the cap", async () => {
    const outside = await sandbox.exports.sizeOf("/etc/passwd", 1_000_000);
    const over = await sandbox.exports.sizeOf("/workspace/.out/1.log", 1);

    assert.equal(outside.ok, false);
    assert.equal(over.ok, false);
  });
});
