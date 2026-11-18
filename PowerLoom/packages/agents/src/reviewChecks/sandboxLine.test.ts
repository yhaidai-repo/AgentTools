import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { inSandboxLine, outcomeOfOutput } from "./sandboxLine";

// The wrapped line as the sandbox runs it (bash without a profile); null where there is no bash.
function ranInBash(line: string): string | null {
  const ran = spawnSync("bash", ["--noprofile", "--norc", "-c", inSandboxLine(line)], { encoding: "utf8" });

  return ran.error ? null : ran.stdout;
}

describe("inSandboxLine", () => {
  it("prints the finding-shaped lines, then the exit code and the end of the log, whatever else the command printed", () => {
    const output = ranInBash("printf 'compiling\\nsrc/A.cs(4,5): warning CS1: first\\nlib/b.c:7:2: error: second\\nsummary: 2 problems\\n'; exit 3");

    if (output === null) {
      return;
    }

    const outcome = outcomeOfOutput(output, 0, false, false);

    assert.deepEqual(outcome.diagnostics, ["src/A.cs(4,5): warning CS1: first", "lib/b.c:7:2: error: second"]);
    assert.equal(outcome.exitCode, 3);
    assert.match(outcome.tail, /summary: 2 problems/);
  });

  it("keeps stderr, and reports exit code 0 for a command that passes", () => {
    const output = ranInBash("echo 'x.ts(1,1): warning W: on stderr' >&2");

    if (output === null) {
      return;
    }

    const outcome = outcomeOfOutput(output, 0, false, false);

    assert.deepEqual(outcome.diagnostics, ["x.ts(1,1): warning W: on stderr"]);
    assert.equal(outcome.exitCode, 0);
  });

  it("runs a `cd <folder> && <command>` line in a subshell, so the marker and the log are not lost", () => {
    const output = ranInBash("cd / && echo 'a.c:1:1: warning: m'");

    if (output === null) {
      return;
    }

    assert.deepEqual(outcomeOfOutput(output, 0, false, false).diagnostics, ["a.c:1:1: warning: m"]);
  });
});

describe("outcomeOfOutput", () => {
  it("has no exit code for a command the timeout killed, which never printed its marker", () => {
    const outcome = outcomeOfOutput("a.c:1:1: warning: m\n", null, true, false);

    assert.equal(outcome.exitCode, null);
    assert.equal(outcome.timedOut, true);
    assert.deepEqual(outcome.diagnostics, ["a.c:1:1: warning: m"]);
  });

  it("passes on that the sandbox cut the output", () => {
    assert.equal(outcomeOfOutput("", 0, false, true).truncated, true);
  });
});
