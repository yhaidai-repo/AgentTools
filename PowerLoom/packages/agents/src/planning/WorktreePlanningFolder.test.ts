import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { localPlanningInspector } from "./localPlanningInspector";
import { WorktreePlanningFolder } from "./WorktreePlanningFolder";

const SECRETS = { DATABASE_URL: "postgres://runner:db-password@db/app", CLAUDE_CODE_OAUTH_TOKEN: "oauth-token-value", SANDBOX_TOKEN: "sandbox-token-value", POSTGRES_PASSWORD: "db-password" };
const roots: string[] = [];
const before: Record<string, string | undefined> = {};

// A stand-in for GSD's tool that reports the environment it was started with.
function worktreeWithTool(): string {
  const root = mkdtempSync(join(tmpdir(), "planning-folder-"));
  const tool = join(root, ".claude", "gsd-core", "bin", "gsd-tools.cjs");

  roots.push(root);
  mkdirSync(join(tool, ".."), { recursive: true });
  writeFileSync(tool, "console.log(JSON.stringify({ args: process.argv.slice(2), env: process.env, home: process.env.HOME }));\n");

  return root;
}

afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));

  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
});

describe("WorktreePlanningFolder.inspect", () => {
  it("runs the worktree's GSD tool with the minimal environment of an agent's shell, none of the runner's secrets", async () => {
    for (const [name, value] of Object.entries(SECRETS)) {
      before[name] = process.env[name];
      process.env[name] = value;
    }

    const worktree = worktreeWithTool();

    const seen = (await new WorktreePlanningFolder(worktree, localPlanningInspector).inspect()) as { args: string[]; env: Record<string, string>; home: string };

    assert.deepEqual(seen.args, ["planning", "inspect"]);

    for (const name of Object.keys(SECRETS)) {
      assert.equal(seen.env[name], undefined, name);
    }

    assert.notEqual(seen.home, process.env.HOME);
    assert.ok(seen.env.PATH);
  });
});
