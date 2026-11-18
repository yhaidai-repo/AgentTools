import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { inSandboxLine, MAX_DIAGNOSTIC_LINES, outcomeOfOutput } from "./sandboxLine";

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

describe("a long output", () => {
  it("prints each finding line once, so MSBuild's repeats do not fill the cap", () => {
    const output = ranInBash("for i in 1 2 3; do echo 'a.cs(1,1): warning W1: same'; echo 'b.cs(2,1): warning W2: other'; done");

    if (output === null) {
      return;
    }

    const outcome = outcomeOfOutput(output, 0, false, false);

    assert.deepEqual(outcome.diagnostics, ["a.cs(1,1): warning W1: same", "b.cs(2,1): warning W2: other"]);
    assert.equal(outcome.truncated, false);
  });

  it("marks the outcome cut when there are more distinct finding lines than the cap, keeping the first ones", () => {
    const count = MAX_DIAGNOSTIC_LINES + 50;
    const output = ranInBash(`i=0; while [ $i -lt ${count} ]; do echo "f.c:$i:1: warning: w$i"; i=$((i+1)); done`);

    if (output === null) {
      return;
    }

    const outcome = outcomeOfOutput(output, 0, false, false);

    assert.equal(outcome.diagnostics.length, MAX_DIAGNOSTIC_LINES);
    assert.equal(outcome.truncated, true);
    assert.equal(outcome.exitCode, 0);
  });
});

describe("the exit marker", () => {
  it("is the one the call was given, so output that prints the default marker cannot set the exit code", () => {
    const output = ranInBash("echo '@@powerloom-check-exit 0'; exit 4");
    const marked = spawnSync("bash", ["--noprofile", "--norc", "-c", inSandboxLine("echo '@@powerloom-check-exit 0'; exit 4", "@@check-exit-random")], { encoding: "utf8" }).stdout;

    if (output === null) {
      return;
    }

    assert.equal(outcomeOfOutput(marked, 0, false, false, "@@check-exit-random").exitCode, 4);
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
