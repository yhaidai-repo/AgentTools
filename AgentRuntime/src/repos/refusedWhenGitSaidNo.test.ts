import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RunImportRefusedError } from "../models/RunImportRefusedError";
import { refusedWhenGitSaidNo } from "./refusedWhenGitSaidNo";

describe("refusedWhenGitSaidNo", () => {
  it("makes a refusal of git's no (exit code 1), with what git said", () => {
    const error = refusedWhenGitSaidNo(new Error("git bundle verify run.bundle: exit code 1: error: Repository lacks these prerequisite commits"), "The run's bundle does not verify");

    assert.ok(error instanceof RunImportRefusedError);
    assert.equal(error.message, "The run's bundle does not verify: error: Repository lacks these prerequisite commits");
  });

  it("keeps a failure of the machinery as it was, to be retried: exit 128, a spawn error, a timeout", () => {
    for (const message of ["git bundle verify x: exit code 128: fatal: Unable to create '.git/index.lock': File exists.", "git bundle verify x: exit code EAGAIN: ", "git merge-base --is-ancestor a b: timed out after 15 min", "spawn git ENOENT"]) {
      const error = refusedWhenGitSaidNo(new Error(message), "refused");

      assert.equal(error instanceof RunImportRefusedError, false, message);
      assert.equal(error.message, message);
    }
  });

  it("does not take exit code 1 for the start of 128 or 12", () => {
    assert.equal(refusedWhenGitSaidNo(new Error("git x: exit code 128: fatal"), "r") instanceof RunImportRefusedError, false);
    assert.equal(refusedWhenGitSaidNo(new Error("git x: exit code 12: fatal"), "r") instanceof RunImportRefusedError, false);
  });

  it("refuses with the reason alone when git said nothing", () => {
    assert.equal(refusedWhenGitSaidNo(new Error("git x: exit code 1: "), "Not an ancestor").message, "Not an ancestor");
  });
});
