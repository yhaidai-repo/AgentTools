import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { AgentShellEnv } from "./AgentShellEnv";
import type { ShellResult } from "../testSupport/models/ShellResult";
import { RUNNER_SECRETS, ShellTestScratch } from "../testSupport/shellTestScratch";

const RUN_ENV = { GIT_AUTHOR_NAME: "Ada User", GIT_AUTHOR_EMAIL: "ada@example.test", GIT_COMMITTER_NAME: "Ada User", GIT_COMMITTER_EMAIL: "ada@example.test" };
const scratches: ShellTestScratch[] = [];
const shells: AgentShellEnv[] = [];

function agentShell(): { scratch: ShellTestScratch; shell: AgentShellEnv; run: (command: string) => ShellResult } {
  const scratch = new ShellTestScratch();
  const shell = new AgentShellEnv(RUN_ENV, scratch.runnerEnv, scratch.folder("tmp"));

  scratches.push(scratch);
  shells.push(shell);

  return { scratch, shell, run: (command) => scratch.run(shell.wrap(command), scratch.root) };
}

afterEach(() => {
  shells.splice(0).forEach((shell) => shell.dispose());
  scratches.splice(0).forEach((scratch) => scratch.dispose());
});

describe("AgentShellEnv", () => {
  it("runs a command with no runner secret in its environment, where the same command without it sees them", () => {
    const { scratch, run } = agentShell();

    const unprotected = scratch.run("env", scratch.root).stdout;
    const protectedEnv = run("env").stdout;

    for (const [name, value] of Object.entries(RUNNER_SECRETS)) {
      assert.match(unprotected, new RegExp(`^${name}=${value}$`, "m"), `${name} is in the unprotected shell`);
      assert.doesNotMatch(protectedEnv, new RegExp(name), name);
      assert.doesNotMatch(protectedEnv, new RegExp(value), name);
    }
  });

  it("gives the command the minimal environment: its own home, the commit identity, no prompt and git's settings", () => {
    const { scratch, run } = agentShell();
    const lines = run("env").stdout.split(/\r?\n/);
    const value = (name: string) => lines.find((line) => line.startsWith(`${name}=`))?.slice(name.length + 1);

    assert.match(value("HOME") ?? "", /agenttools-shell-/);
    assert.notEqual(value("HOME"), scratch.home);
    assert.equal(value("GIT_AUTHOR_NAME"), "Ada User");
    assert.equal(value("GIT_TERMINAL_PROMPT"), "0");
    assert.equal(value("GIT_CONFIG_COUNT"), "5");
    assert.equal(value("GIT_CONFIG_KEY_1"), "core.hooksPath");
    assert.equal(value("GIT_CONFIG_VALUE_1"), "/dev/null");
  });

  it("keeps a command's quotes, here-documents, dollar signs and exit code", () => {
    const { run } = agentShell();

    const quoted = run(`echo "it's $((1+2))" 'and \\$HOME'`);
    const message = run(`echo "$(cat <<'EOF'\nline one\nline 'two' $HOME\nEOF\n)"`);
    const failing = run("echo out; echo err >&2; exit 7");

    assert.equal(quoted.stdout.trim(), "it's 3 and \\$HOME");
    assert.equal(message.stdout.trim(), "line one\nline 'two' $HOME");
    assert.deepEqual([failing.status, failing.stdout.trim(), failing.stderr.trim()], [7, "out", "err"]);
  });

  it("carries a `cd` over to the next command, as the tool expects, and keeps the exit code", () => {
    const { scratch, shell } = agentShell();
    const project = scratch.folder("project");

    scratch.folder("project/sub");

    const calls = [shell.wrap("cd sub && pwd"), 'echo "after first: $(pwd)"', shell.wrap("pwd; exit 3"), 'echo "status $? in $(pwd)"'];
    const lines = scratch.run(calls.join("\n"), project).stdout.trim().split(/\r?\n/);

    assert.match(lines[0], /project\/sub$/);
    assert.match(lines[1], /^after first: .*project\/sub$/);
    assert.match(lines[2], /project\/sub$/);
    assert.match(lines[3], /^status 3 in .*project\/sub$/);
  });

  it("leaves the outer shell where it is when the command cannot report a folder", () => {
    const { scratch, shell } = agentShell();
    const project = scratch.folder("project");

    const lines = scratch.run(`${shell.wrap("trap - EXIT; cd /; echo moved")}\necho "still: $(pwd)"`, project).stdout.trim().split(/\r?\n/);

    assert.equal(lines[0], "moved");
    assert.match(lines[1], /still: .*project$/);
  });

  it("removes the run's home when the run ends", () => {
    const { shell, run } = agentShell();
    const home = run("echo $HOME").stdout.trim();

    assert.equal(existsSync(home), true);

    shell.dispose();

    assert.equal(existsSync(home), false);
  });

  it("has nothing to remove for a run that ran no command", () => {
    const { shell } = agentShell();

    assert.doesNotThrow(() => shell.dispose());
  });
});
