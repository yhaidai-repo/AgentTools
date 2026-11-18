import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { isPrepared, prepareCheck, shellQuoted } from "./checkCommand";

// What a POSIX shell makes of a prepared line: the arguments printf is given, one per line; null where there is no bash.
function argumentsOf(line: string): string[] | null {
  const ran = spawnSync("bash", ["-c", line], { encoding: "utf8" });

  return ran.error ? null : ran.stdout.split("\n").slice(0, -1);
}

describe("prepareCheck", () => {
  it("runs a command without {files} as it is, on the whole repo", () => {
    assert.deepEqual(prepareCheck("dotnet build --no-restore", ["a.cs"], 200), { line: "dotnet build --no-restore", cdFolder: null });
  });

  it("puts each changed file in as a quoted argument of its own", () => {
    const prepared = prepareCheck("eslint {files}", ["src/a.ts", "src/b c.ts"], 200);

    assert.deepEqual(prepared, { line: "eslint 'src/a.ts' 'src/b c.ts'", cdFolder: null });
  });

  it("never lets a file name reach the shell: spaces, ;, $(…), backticks, quotes and a leading dash stay one argument", () => {
    const names = ["a b.cs", "x;touch pwned.cs", "$(touch pwned).cs", "`touch pwned`.cs", "it's.cs", "-rf.cs", "q\"uote.cs"];
    const prepared = prepareCheck("printf '%s\\n' {files}", names, 200);

    assert.ok(isPrepared(prepared));

    const parsed = argumentsOf(prepared.line);

    if (parsed === null) {
      return;
    }

    assert.deepEqual(parsed, names.map((name) => (name.startsWith("-") ? `./${name}` : name)));
  });

  it("leaves out a file whose name holds a newline or another control character", () => {
    const prepared = prepareCheck("lint {files}", ["a.cs", "b\nc.cs", "d\u0007.cs"], 200);

    assert.deepEqual(prepared, { line: "lint 'a.cs'", cdFolder: null });
  });

  it("passes at most maxFiles files", () => {
    const prepared = prepareCheck("lint {files}", ["a", "b", "c"], 2);

    assert.deepEqual(prepared, { line: "lint 'a' 'b'", cdFolder: null });
  });

  it("names the files from the folder a cd goes to, and only those below it", () => {
    const prepared = prepareCheck("cd web && eslint {files}", ["web/src/a.ts", "api/b.cs", "webx/c.ts"], 200);

    assert.deepEqual(prepared, { line: "cd web && eslint 'src/a.ts'", cdFolder: "web" });
  });

  it("skips a {files} check that has no file to take, saying so", () => {
    assert.deepEqual(prepareCheck("cd web && eslint {files}", ["api/b.cs"], 200), { skipped: "no changed file for it to check", noFiles: true });
    assert.deepEqual(prepareCheck("eslint {files}", [], 200), { skipped: "no changed file for it to check", noFiles: true });
  });

  it("writes a name with $& in it as it is, not as the replacement pattern", () => {
    const prepared = prepareCheck("lint {files}", ["a$&b.cs"], 200);

    assert.deepEqual(prepared, { line: "lint 'a$&b.cs'", cdFolder: null });
  });
});

describe("shellQuoted", () => {
  it("closes and reopens the quote around a quote", () => {
    assert.equal(shellQuoted("it's"), "'it'\\''s'");
  });
});
