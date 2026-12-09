import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { exitCodeOf, GitCommandError } from "./GitCommandError";
import { gitOrEmpty } from "./git";

const folders: string[] = [];

function scratch(): string {
  const folder = mkdtempSync(join(tmpdir(), "git-exit-"));

  folders.push(folder);

  return folder;
}

afterEach(() => {
  folders.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true }));
});

describe("exitCodeOf", () => {
  it("reads the code of a git error, else the one in the message", () => {
    assert.equal(exitCodeOf(new GitCommandError("git x: exit code 2: no", "no", false, 2)), 2);
    assert.equal(exitCodeOf(new Error("git x: exit code 128: fatal")), 128);
    assert.equal(exitCodeOf(new Error("git x: exit code 1: ")), 1);
  });

  it("is null for a timeout, a signal and an error that is not git's", () => {
    assert.equal(exitCodeOf(new GitCommandError("git x: timed out after 1 min", "", true)), null);
    assert.equal(exitCodeOf(new Error("git x: exit code SIGTERM: ")), null);
    assert.equal(exitCodeOf(new Error("spawn git ENOENT")), null);
  });
});

describe("gitOrEmpty", () => {
  it("answers empty when git grep finds nothing (exit 1)", async () => {
    const folder = scratch();

    execFileSync("git", ["init", "-q"], { cwd: folder });

    assert.equal(await gitOrEmpty(["grep", "-n", "nothing-like-this"], folder), "");
  });

  it("rethrows any other failure, such as exit 128 outside a repository", async () => {
    await assert.rejects(gitOrEmpty(["grep", "-n", "x"], scratch()), (error: unknown) => exitCodeOf(error) === 128);
  });
});
