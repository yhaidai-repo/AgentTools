import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { containsSecret, isSecretFileName } from "../secrets/secretPatterns";
import { worktreeMembers } from "./worktreeMembers";

function worktreeWith(files: Record<string, string>): string {
  const folder = mkdtempSync(join(tmpdir(), "worktree-members-"));

  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(folder, file, ".."), { recursive: true });
    writeFileSync(join(folder, file), text);
  }

  return folder;
}

describe("worktreeMembers", () => {
  it("lists the root's entries except .git and node_modules, and the checked folders file by file", () => {
    const folder = worktreeWith({ ".git": "gitdir: x", "node_modules/a.js": "", "src/App.cs": "", ".planning/STATE.md": "state", ".claude/gsd-core/bin/tool.cjs": "code", "README.md": "" });

    const { members, leftOut } = worktreeMembers(folder);

    assert.deepEqual([...members].sort(), ["./.claude/gsd-core/bin/tool.cjs", "./.planning/STATE.md", "./README.md", "./src"]);
    assert.deepEqual(leftOut, []);
  });

  it("leaves out files of .planning and .claude that hold a secret by name", () => {
    const folder = worktreeWith({ ".claude/settings.json": "{}", ".claude/settings.local.json": "{}", ".claude/.credentials.json": "{}", ".planning/.env": "A=1", ".planning/.env.example": "A=", ".planning/server.pem": "x", ".claude/appsettings.Production.json": "{}" });

    const { members, leftOut } = worktreeMembers(folder);

    assert.deepEqual([...members].sort(), ["./.claude/settings.json", "./.planning/.env.example"]);
    assert.deepEqual([...leftOut].sort(), [".claude/.credentials.json", ".claude/appsettings.Production.json", ".claude/settings.local.json", ".planning/.env", ".planning/server.pem"]);
  });

  it("leaves out files whose text holds a key, a token or a connection string", () => {
    const folder = worktreeWith({
      ".planning/notes.md": "Use the feed with Password=Hunter2Hunter2 for restore",
      ".claude/hooks/a.js": "const token = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789';",
      ".claude/key.txt": "-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----",
      ".claude/conn.txt": "Server=db;Database=x;User Id=u;AccountKey=abcdEFGH1234abcd==",
      ".planning/PLAN.md": "Plan: add a column. Passwords are never logged.",
    });

    const { members, leftOut } = worktreeMembers(folder);

    assert.deepEqual(members, ["./.planning/PLAN.md"]);
    assert.equal(leftOut.length, 4);
  });

  it("does not follow a folder named node_modules or .git inside a checked folder", () => {
    const folder = worktreeWith({ ".claude/node_modules/x.js": "", ".claude/.git/config": "", ".claude/ok.md": "ok" });

    assert.deepEqual(worktreeMembers(folder).members, ["./.claude/ok.md"]);
  });

  it("leaves out the files tools keep sign-ins in", () => {
    const folder = worktreeWith({ ".claude/.mcp.json": "{}", ".claude/.npmrc": "x", ".planning/nuget.config": "<c/>", ".planning/auth.json": "{}", ".planning/keep.md": "ok" });

    const { members, leftOut } = worktreeMembers(folder);

    assert.deepEqual(members, ["./.planning/keep.md"]);
    assert.equal(leftOut.length, 4);
  });

  it("does not follow a link: a checked folder that is one, or a link inside it", (context) => {
    const folder = worktreeWith({ "outside/secret.txt": "x", ".planning/ok.md": "ok" });

    try {
      symlinkSync(join(folder, "outside"), join(folder, ".claude"), "junction");
      symlinkSync(join(folder, "outside", "secret.txt"), join(folder, ".planning", "link.md"));
    } catch {
      return context.skip("this host cannot make links");
    }

    const { members, leftOut } = worktreeMembers(folder);

    assert.deepEqual([...members].sort(), ["./.planning/ok.md", "./outside"]);
    assert.deepEqual([...leftOut].sort(), [".claude", ".planning/link.md"]);
  });

  it("leaves out a file too large to scan", () => {
    const folder = worktreeWith({ ".planning/big.log": "x".repeat(1024 * 1024 + 1), ".planning/small.md": "s" });

    const { members, leftOut } = worktreeMembers(folder);

    assert.deepEqual(members, ["./.planning/small.md"]);
    assert.deepEqual(leftOut, [".planning/big.log"]);
  });
});

describe("worktreeMembers verdict cache", () => {
  it("judges a file again once its size or time changes", () => {
    const folder = worktreeWith({ ".planning/notes.md": "plain text" });

    assert.deepEqual(worktreeMembers(folder).members, ["./.planning/notes.md"]);

    writeFileSync(join(folder, ".planning/notes.md"), "Password=Hunter2Hunter2 now");

    assert.deepEqual(worktreeMembers(folder).leftOut, [".planning/notes.md"]);
  });
});

describe("secret checks", () => {
  it("knows secret file names, but not example env files", () => {
    assert.ok(isSecretFileName(".env"));
    assert.ok(isSecretFileName(".env.local"));
    assert.ok(!isSecretFileName(".env.sample"));
    assert.ok(isSecretFileName("id.key"));
    assert.ok(!isSecretFileName("keys.md"));
  });

  it("does not take ordinary prose or code for a secret", () => {
    assert.ok(!containsSecret("Set the password in the vault; never commit a token."));
    assert.ok(!containsSecret("const apiKey = process.env.API_KEY;"));
  });
});
