import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checksText, filesPlaceholderProblem, parseChecksText, repoChecksInput } from "./repoChecks";

describe("the Settings text of check commands", () => {
  it("splits each line at its first colon and writes the same lines back", () => {
    const parsed = parseChecksText("warnings: dotnet build --no-restore\n\n format : dotnet format --include {files} --severity a:b ");

    assert.deepEqual(parsed, { checks: [{ name: "warnings", command: "dotnet build --no-restore" }, { name: "format", command: "dotnet format --include {files} --severity a:b" }] });
    assert.equal(checksText((parsed as { checks: never[] }).checks), "warnings: dotnet build --no-restore\nformat: dotnet format --include {files} --severity a:b");
  });

  it("names the line that is not name: command, and reads an empty text as no checks", () => {
    assert.deepEqual(parseChecksText("dotnet build"), { error: "\"dotnet build\" is not \"name: command\"" });
    assert.deepEqual(parseChecksText(""), { checks: [] });
  });
});

describe("repoChecksInput", () => {
  it("accepts a routed command, with or without {files}", () => {
    assert.equal(repoChecksInput.safeParse([{ name: "types", command: "tsc --noEmit" }, { name: "lint", command: "cd web && eslint {files}" }]).success, true);
  });

  it("refuses a compound command, an empty one, a repeated name and more than ten checks", () => {
    assert.equal(repoChecksInput.safeParse([{ name: "a", command: "tsc && eslint ." }]).success, false);
    assert.equal(repoChecksInput.safeParse([{ name: "a", command: "" }]).success, false);
    assert.equal(repoChecksInput.safeParse([{ name: "a", command: "x" }, { name: "A", command: "y" }]).success, false);
    assert.equal(repoChecksInput.safeParse(Array.from({ length: 11 }, (_, index) => ({ name: `c${index}`, command: "x" }))).success, false);
  });
});

describe("the {files} placeholder", () => {
  it("accepts it once and bare, or not at all", () => {
    for (const command of ["eslint {files}", "dotnet format --verify-no-changes --include {files}", "tsc --noEmit", "git diff --check -- {files}", "tool --opt \"a b\" --name 'x y' {files}", "tool --name \"a\\\"b\" {files}"]) {
      assert.equal(filesPlaceholderProblem(command), null, command);
    }
  });

  it("refuses a typo, an unterminated token, another token, a repeat and a quoted list", () => {
    for (const command of ["eslint {file}", "eslint {files", "eslint {}", "eslint {files} {other}", "eslint {files} {files}", "eslint '{files}'", 'eslint "{files}"', 'sh -c "lint {files} x"', "bash -c 'lint {files} x'", 'tool --opt "a b" "x {files}"', "eval lint {files}", "pwsh -Command lint {files}"]) {
      assert.notEqual(filesPlaceholderProblem(command), null, command);
      assert.equal(repoChecksInput.safeParse([{ name: "a", command }]).success, false, command);
    }
  });
});
