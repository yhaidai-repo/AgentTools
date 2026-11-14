import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gitCommand } from "./gitSegment";
import { publishingLabel } from "./publishingCommands";

describe("gitCommand", () => {
  it("finds the subcommand after git's own options and their values", () => {
    assert.deepEqual(gitCommand("git -C sub -c user.name=Ada commit -m x"), { subcommand: "commit", args: ["-m", "x"] });
    assert.deepEqual(gitCommand("git --git-dir .git --work-tree . status"), { subcommand: "status", args: [] });
    assert.deepEqual(gitCommand("git --config-env core.hooksPath=HOOKS log -1"), { subcommand: "log", args: ["-1"] });
    assert.deepEqual(gitCommand("git.exe --no-pager diff"), { subcommand: "diff", args: [] });
  });

  it("answers null for a segment that is not git, or has no subcommand", () => {
    assert.equal(gitCommand("ls -la"), null);
    assert.equal(gitCommand("git --version"), null);
  });
});

describe("publishingLabel", () => {
  it("names the remote commands, whatever options come before them", () => {
    assert.equal(publishingLabel("git -C sub -c http.extraHeader=x fetch --all"), "git fetch");
    assert.equal(publishingLabel("cd app && git pull --rebase"), "git pull");
    assert.equal(publishingLabel("git clone https://example.test/app.git"), "git clone");
    assert.equal(publishingLabel("git remote -v"), "git remote");
    assert.equal(publishingLabel("git push origin HEAD"), "git push");
    assert.equal(publishingLabel("gh pr create"), "gh pr");
  });

  it("leaves commands that only mention the words, or name a folder after them", () => {
    assert.equal(publishingLabel("git -C remote status"), null);
    assert.equal(publishingLabel("git commit -m \"git fetch is slow\""), null);
    assert.equal(publishingLabel("grep -rn \"git push\" docs"), null);
    assert.equal(publishingLabel("git config --get remote.origin.url"), null);
  });
});
