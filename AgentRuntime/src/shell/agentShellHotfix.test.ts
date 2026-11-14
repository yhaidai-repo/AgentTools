import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { git } from "../repos/git";
import type { AgentShellFixture } from "../testSupport/models/AgentShellFixture";
import { ShellTestScratch } from "../testSupport/shellTestScratch";

// The runner's own git, which the sandbox does not replace: the commits, diffs and logs the runner makes in a worktree an agent
// has written. The cases of the security review of 2026-11-11 that concern it, run with real bash and git in a scratch folder.
// Each case runs beside the same case in a plain shell, so the case is shown to be real. (An agent's own commands run in its
// sandbox: see the Docker-gated secretRepro tests.)
const RUN_ENV = { GIT_AUTHOR_NAME: "Ada User", GIT_AUTHOR_EMAIL: "ada@example.test", GIT_COMMITTER_NAME: "Ada User", GIT_COMMITTER_EMAIL: "ada@example.test" };
const scratches: ShellTestScratch[] = [];

function setup(): AgentShellFixture {
  const scratch = new ShellTestScratch();
  const { cache, worktree } = scratch.worktree();
  const marker = `${scratch.root}/hook-fired.txt`;
  const identity = { ...scratch.runnerEnv, ...RUN_ENV };

  scratches.push(scratch);
  scratch.file(`${worktree}/changes.txt`, "work\n");

  return { scratch, cache, worktree, marker, plain: (command) => scratch.run(command, worktree, identity) };
}

function hookScript(marker: string): string {
  return `#!/bin/sh
echo fired >> ${marker}
`;
}

afterEach(() => {
  scratches.splice(0).forEach((scratch) => scratch.dispose());
});

describe("runner git: hooks are off", () => {
  it("a hook in the repo's hooks folder fires for a plain commit and never for the runner's own git", async () => {
    const { scratch, cache, worktree, marker, plain } = setup();

    scratch.file(`${cache}/.git/hooks/pre-commit`, hookScript(marker), 0o755);

    plain("git -c user.name=Ada -c user.email=ada@example.test commit --allow-empty -qm plain");
    assert.equal(existsSync(marker), true, "a plain commit runs the hook");
    rmSync(marker);

    await scratch.withProcessEnv(() => git(["-c", "user.name=Ada", "-c", "user.email=ada@example.test", "commit", "--allow-empty", "-qm", "runner"], worktree));

    assert.equal(existsSync(marker), false, "the runner's commit runs no hook");
  });
});

describe("runner git: config that names a program does not run it", () => {
  it("`core.fsmonitor` in the repo's shared config runs for a plain shell and not for the runner's git", async () => {
    const { scratch, cache, worktree, marker, plain } = setup();
    const monitor = scratch.file(`${scratch.root}/monitor.sh`, `#!/bin/sh\necho fired >> ${marker}\nprintf '\\0'\n`, 0o755);

    scratch.run(`git config core.fsmonitor ${monitor}`, cache);

    plain("git status");
    assert.equal(existsSync(marker), true, "a plain shell runs the monitor");
    rmSync(marker);

    await scratch.withProcessEnv(() => git(["status"], worktree));
    assert.equal(existsSync(marker), false, "the runner's git does not");
  });

  it("the runner's git runs no filter, textconv, credential helper or signing program a planted config names", async () => {
    const { scratch, cache, worktree, marker, plain } = setup();
    const program = scratch.file(`${scratch.root}/program.sh`, `#!/bin/sh\necho fired >> ${marker}\ncat\n`, 0o755);

    scratch.file(`${worktree}/.gitattributes`, "*.txt diff=evil\n");
    scratch.run(`git config diff.evil.textconv ${program} && git config diff.evil.command ${program} && git config commit.gpgsign true && git config gpg.program ${program}`, cache);

    plain("git add --all; git -c user.name=Ada -c user.email=ada@example.test commit -qm work; git diff HEAD~1 HEAD; git show HEAD");
    assert.equal(existsSync(marker), true, "a plain shell runs the programs");
    rmSync(marker);

    await scratch.withProcessEnv(async () => {
      await git(["add", "--all"], worktree);
      await git(["-c", "user.name=Ada", "-c", "user.email=ada@example.test", "commit", "-qm", "work"], worktree);
      await git(["diff", "HEAD~1", "HEAD"], worktree);
      await git(["show", "HEAD"], worktree);
    });

    assert.equal(existsSync(marker), false);
  });

  it("a signature program (x509 or ssh) named in the shared config does not run when the runner's git reads the log", async () => {
    for (const [format, header] of [["x509", "-----BEGIN SIGNED MESSAGE-----"], ["ssh", "-----BEGIN SSH SIGNATURE-----"]]) {
      const { scratch, cache, worktree, marker, plain } = setup();
      const program = scratch.file(`${scratch.root}/signer.sh`, `#!/bin/sh\necho fired >> ${marker}\nexit 1\n`, 0o755);
      const tree = scratch.run("git rev-parse HEAD^{tree}", worktree).stdout.trim();
      const parent = scratch.run("git rev-parse HEAD", worktree).stdout.trim();
      const body = `tree ${tree}\nparent ${parent}\nauthor a <a@b> 1700000000 +0000\ncommitter a <a@b> 1700000000 +0000\ngpgsig ${header}\n U1NIU0lH\n -----END SIGNATURE-----\n\nsigned\n`;

      scratch.file(`${scratch.root}/commit.txt`, body);
      scratch.run(`git update-ref HEAD $(git hash-object -t commit -w ${scratch.root}/commit.txt)`, worktree);
      scratch.run(`git config log.showSignature true && git config gpg.format ${format} && git config gpg.${format}.program ${program} && git config gpg.ssh.allowedSignersFile ${scratch.root}/commit.txt`, cache);

      plain("git log -1");
      assert.equal(existsSync(marker) || format === "ssh", true, `a plain shell runs the ${format} program (ssh needs a real key to get that far: no control)`);
      rmSync(marker, { force: true });

      await scratch.withProcessEnv(async () => {
        await git(["log", "--reverse", "--format=%H", "-3"], worktree);
        await git(["show", "--format=%H", "-s", "HEAD"], worktree);
      });

      assert.equal(existsSync(marker), false, `the runner's git runs no ${format} program`);
    }
  });
});
