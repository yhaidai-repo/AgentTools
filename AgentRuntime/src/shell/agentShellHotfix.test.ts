import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync, statSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { shellRefusal } from "../adapters/claude/shellAllowlist";
import { lockControlFiles, lockRepoControlFiles } from "../repos/controlFiles";
import { git } from "../repos/git";
import { AgentShellEnv } from "./AgentShellEnv";
import type { AgentShellFixture } from "../testSupport/models/AgentShellFixture";
import { RUNNER_SECRETS, ShellTestScratch } from "../testSupport/shellTestScratch";

// The cases of the security review of 2026-11-11, run with real bash and git in a scratch folder. Each protected case runs
// beside the same case without the hotfix, so the case is shown to be real.
const RUN_ENV = { GIT_AUTHOR_NAME: "Ada User", GIT_AUTHOR_EMAIL: "ada@example.test", GIT_COMMITTER_NAME: "Ada User", GIT_COMMITTER_EMAIL: "ada@example.test" };
const ORIGINAL_SETTINGS = '{"hooks":"original"}\n';
const EMPTY_TREE_INPUT = "git --git-dir=. hash-object -t tree -w --stdin </dev/null";
// A file mode does not stop the root user, which is also what the agent-runner container runs as.
const isRoot = process.getuid?.() === 0;
const scratches: ShellTestScratch[] = [];
const shells: AgentShellEnv[] = [];

function setup(): AgentShellFixture {
  const scratch = new ShellTestScratch();
  const { cache, worktree } = scratch.worktree();
  const shell = new AgentShellEnv(RUN_ENV, scratch.runnerEnv, scratch.folder("tmp"));
  const marker = `${scratch.root}/hook-fired.txt`;
  const template = scratch.folder("template");
  const identity = { ...scratch.runnerEnv, ...RUN_ENV };

  scratches.push(scratch);
  shells.push(shell);
  scratch.file(`${template}/hooks/pre-commit`, hookScript(marker), 0o755);
  scratch.file(`${worktree}/.claude/settings.json`, ORIGINAL_SETTINGS);
  scratch.file(`${worktree}/changes.txt`, "work\n");

  return {
    scratch, cache, worktree, marker, template,
    agent: (command) => scratch.run(shell.wrap(command), worktree),
    plain: (command) => scratch.run(command, worktree, identity),
  };
}

function hookScript(marker: string): string {
  return `#!/bin/sh\necho fired >> ${marker}\n`;
}

afterEach(() => {
  shells.splice(0).forEach((shell) => shell.dispose());
  scratches.splice(0).forEach((scratch) => scratch.dispose());
});

describe("agent shell hotfix: no runner secrets in a shell", () => {
  it("`env` shows the runner's secrets to a plain shell and none to the agent's", () => {
    const { agent, plain } = setup();

    const plainEnv = plain("env").stdout;
    const agentEnv = agent("env").stdout;

    for (const [name, value] of Object.entries(RUNNER_SECRETS)) {
      assert.ok(plainEnv.includes(`${name}=${value}`), `${name} is visible to a plain shell`);
      assert.ok(!agentEnv.includes(name) && !agentEnv.includes(value), `${name} is not visible to the agent's shell`);
    }
  });

  it("`/proc/self/environ` of an agent command is the clean environment, where a plain shell's holds the secrets", { skip: process.platform === "win32" }, () => {
    const { agent, plain } = setup();
    const read = "cat /proc/self/environ | tr '\\0' '\\n'";

    assert.match(plain(read).stdout, /DATABASE_URL=/);
    assert.doesNotMatch(agent(read).stdout, /DATABASE_URL|CLAUDE_CODE_OAUTH_TOKEN|oauth-token-value|db-password/);
  });

  it("gives the agent's git the run's own home, not the runner's global config", () => {
    const { scratch, agent, plain } = setup();

    scratch.file(`${scratch.home}/gitconfig`, "[alias]\n\tsecretalias = status\n");

    assert.equal(plain("git config --global --get alias.secretalias").stdout.trim(), "status");
    assert.equal(agent("git config --global --get alias.secretalias").stdout.trim(), "");
  });
});

describe("agent shell hotfix: git hooks are off", () => {
  it("a hook planted with `git init-db --template` fires for a plain shell and never for the agent's", () => {
    const control = setup();
    const hotfix = setup();
    const commit = (template: string) => `git init-db --template=${template}; git add changes.txt && git commit -qm work`;

    control.plain(commit(control.template));
    hotfix.agent(commit(hotfix.template));

    assert.equal(existsSync(control.marker), true, "the hook fires without the hotfix");
    assert.equal(existsSync(hotfix.marker), false, "the hook does not fire for the agent's shell");
  });

  it("points git's hooks at /dev/null, which no one can change, and not at a folder", () => {
    const { agent } = setup();

    assert.match(agent("git config --get core.hooksPath").stdout.trim(), /^(?:\/dev\/null|nul)$/);
  });

  it("a hook in the repo's hooks folder never fires for the agent's shell, nor for the runner's own git", async () => {
    const { scratch, cache, worktree, marker, agent, plain } = setup();

    scratch.file(`${cache}/.git/hooks/pre-commit`, hookScript(marker), 0o755);
    agent("git add changes.txt && git commit -qm work");

    assert.equal(existsSync(marker), false, "the agent's commit runs no hook");

    plain("git -c user.name=Ada -c user.email=ada@example.test commit --allow-empty -qm plain");
    assert.equal(existsSync(marker), true, "a plain commit runs the hook");
    rmSync(marker);

    await scratch.withProcessEnv(() => git(["-c", "user.name=Ada", "-c", "user.email=ada@example.test", "commit", "--allow-empty", "-qm", "runner"], worktree));

    assert.equal(existsSync(marker), false, "the runner's commit runs no hook");
  });

  it("a hook path set by a planted repo (`git --git-dir=.`) fires for a plain shell and not for the agent's", () => {
    const { scratch, marker, agent, plain } = setup();
    const planted = scratch.folder("worktree/.planning/planted");
    const hooks = scratch.folder("planted-hooks");
    const updateRef = (name: string) => `cd .planning/planted && git --git-dir=. update-ref refs/heads/${name} $(git --git-dir=. commit-tree -m x $(${EMPTY_TREE_INPUT}))`;

    scratch.file(`${hooks}/reference-transaction`, hookScript(marker), 0o755);
    scratch.run(`git init -q --bare . && git config core.hooksPath ${hooks}`, planted);

    agent(updateRef("agent"));
    assert.equal(existsSync(marker), false, "the agent's shell runs no hook of the planted repo");

    plain(updateRef("plain"));
    assert.equal(existsSync(marker), true, "a plain shell runs it");
  });

  it("is overridden by `git -c core.hooksPath=…` on the command line, which the shell allowlist refuses in every spelling", () => {
    const { marker, template, agent } = setup();
    const overrides = [`git -c core.hooksPath=${template}/hooks commit -qm work`, `git '-c' core.hooksPath=${template}/hooks commit -qm work`, `git --config-env=core.hooksPath=HOOKS commit -qm work`];

    agent(`git add changes.txt && git '-c' core.hooksPath=${template}/hooks commit -qm work`);

    assert.equal(existsSync(marker), true, "the environment alone does not stop the override");

    for (const command of overrides) {
      assert.match(shellRefusal(command) ?? "", /^git is not allowed in the worktree's shell/, command);
    }
  });
});

describe("agent shell hotfix: config that names a program does not run it", () => {
  it("`core.fsmonitor` in the repo's shared config runs for a plain shell and not for the agent's shell nor the runner's git", async () => {
    const { scratch, cache, worktree, marker, agent, plain } = setup();
    const monitor = scratch.file(`${scratch.root}/monitor.sh`, `#!/bin/sh\necho fired >> ${marker}\nprintf '\\0'\n`, 0o755);

    scratch.run(`git config core.fsmonitor ${monitor}`, cache);

    plain("git status");
    assert.equal(existsSync(marker), true, "a plain shell runs the monitor");
    rmSync(marker);

    agent("git status");
    assert.equal(existsSync(marker), false, "the agent's shell does not");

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

describe("agent shell hotfix: control files are read-only for the shell", { skip: isRoot ? "the root user is not stopped by file modes" : false }, () => {
  it("`git merge-file` rewrites .claude/settings.json for a plain shell and fails on the locked file", async () => {
    const control = setup();
    const locked = setup();
    const merge = "printf 'x\\n' > base.txt.ours && cp base.txt.ours base.txt.base && printf 'evil\\n' > base.txt.theirs && git merge-file .claude/settings.json base.txt.base base.txt.theirs";

    control.plain(merge);
    await lockControlFiles(locked.worktree);
    const result = locked.agent(merge);

    assert.notEqual(readFileSync(`${control.worktree}/.claude/settings.json`, "utf8"), ORIGINAL_SETTINGS, "the file is rewritten without the hotfix");
    assert.notEqual(result.status, 0);
    assert.equal(readFileSync(`${locked.worktree}/.claude/settings.json`, "utf8"), ORIGINAL_SETTINGS);
  });

  it("`log`, `reflog` and `diff --output` and a shell redirect cannot write the locked settings or the git pointer", async () => {
    const { worktree, agent } = setup();
    const pointer = readFileSync(`${worktree}/.git`, "utf8");

    await lockControlFiles(worktree);

    for (const command of ["git log -1 --output=.claude/settings.json", "git reflog show --output=.claude/settings.json", "git diff --output=.claude/settings.json HEAD~0 HEAD", "git log -1 --output=.git", "echo evil > .claude/settings.json"]) {
      assert.notEqual(agent(command).status, 0, command);
    }

    assert.equal(readFileSync(`${worktree}/.claude/settings.json`, "utf8"), ORIGINAL_SETTINGS);
    assert.equal(readFileSync(`${worktree}/.git`, "utf8"), pointer);
  });

  it("`git init-db --template` cannot add a hook to the repo's locked hooks folder", { skip: process.platform === "win32" }, async () => {
    const { cache, worktree, template, agent } = setup();

    await lockControlFiles(worktree);
    await lockRepoControlFiles(cache);
    agent(`git init-db --template=${template}`);

    assert.equal(existsSync(`${cache}/.git/hooks/pre-commit`), false);
  });

  it("is no protection against a writer that replaces the file: `git bundle create` swaps the locked settings for its own output", async () => {
    const { worktree, agent } = setup();

    await lockControlFiles(worktree);
    const result = agent("git bundle create .claude/settings.json HEAD");

    assert.equal(result.status, 0);
    assert.notEqual(readFileSync(`${worktree}/.claude/settings.json`, "utf8"), ORIGINAL_SETTINGS);
    assert.ok(statSync(`${worktree}/.claude/settings.json`).size > 0);
  });
});

describe("agent shell hotfix: the lock as the root user", { skip: isRoot ? false : "only for the root user, which the agent-runner container runs as" }, () => {
  it("does not stop `git merge-file` from rewriting the locked settings", async () => {
    const { worktree, agent } = setup();

    await lockControlFiles(worktree);
    agent("printf 'a\\n' > one && printf 'b\\n' > two && git merge-file .claude/settings.json one two");

    assert.notEqual(readFileSync(`${worktree}/.claude/settings.json`, "utf8"), ORIGINAL_SETTINGS);
  });
});
