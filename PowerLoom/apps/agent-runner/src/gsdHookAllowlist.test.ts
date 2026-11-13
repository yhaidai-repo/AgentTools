import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { onlySafeHooks, restrictGsdHooks } from "./gsdHookAllowlist";

const node = '"$(command -v node)"';
const run = (script: string) => ({ type: "command", command: `${node} "$CLAUDE_PROJECT_DIR"/.claude/hooks/${script}` });
const settings = {
  permissions: { allow: ["Bash(git status)"] },
  hooks: {
    SessionStart: [{ hooks: [run("gsd-check-update.js"), run("gsd-session-state.sh")] }],
    PreToolUse: [
      { matcher: "Bash", hooks: [run("gsd-prompt-guard.js"), run("gsd-validate-commit.sh"), run("gsd-secret-read-guard.js")] },
      { matcher: "Read", hooks: [run("gsd-read-guard.js"), run("gsd-write-guard.js")] },
      { matcher: "Write", hooks: [run("gsd-workflow-guard.js")] },
    ],
    PostToolUse: [{ hooks: [run("gsd-context-monitor.js"), run("gsd-read-injection-scanner.js")] }],
    FileChanged: [{ hooks: [run("gsd-config-reload.js")] }],
  },
};

describe("onlySafeHooks", () => {
  it("keeps the hooks that look only at the hook's input and drops every other, with the matchers and events left empty", () => {
    const kept = onlySafeHooks(settings) as typeof settings;
    const commands = Object.values(kept.hooks).flatMap((matchers) => matchers.flatMap((matcher) => matcher.hooks.map((hook) => hook.command.split("/").at(-1))));

    assert.deepEqual(commands.sort(), ["gsd-prompt-guard.js", "gsd-read-guard.js", "gsd-secret-read-guard.js"]);
    assert.deepEqual(Object.keys(kept.hooks), ["PreToolUse"]);
    assert.deepEqual(kept.hooks.PreToolUse.map((matcher) => (matcher as { matcher?: string }).matcher), ["Bash", "Read"]);
    assert.deepEqual(kept.permissions, settings.permissions);
  });

  it("drops a hook that is not a command or has no script name, and keeps settings without hooks as they are", () => {
    assert.deepEqual(onlySafeHooks({ permissions: {} }), { permissions: {}, hooks: {} });
    assert.deepEqual(onlySafeHooks({ hooks: { Stop: [{ hooks: [{ type: "prompt" }, { command: 7 }, { command: "echo gsd-prompt-guard.js" }] }] } }), { hooks: {} });
  });
});

describe("restrictGsdHooks", () => {
  it("rewrites the worktree's settings.local.json and leaves a worktree without one alone", async () => {
    const worktree = mkdtempSync(join(tmpdir(), "gsd-hooks-allow-"));

    try {
      await restrictGsdHooks(worktree);
      mkdirSync(join(worktree, ".claude"));
      writeFileSync(join(worktree, ".claude", "settings.local.json"), JSON.stringify(settings));
      await restrictGsdHooks(worktree);

      const written = JSON.parse(readFileSync(join(worktree, ".claude", "settings.local.json"), "utf8"));

      assert.deepEqual(Object.keys(written.hooks), ["PreToolUse"]);
      assert.deepEqual(written.permissions, settings.permissions);
    } finally {
      rmSync(worktree, { recursive: true, force: true });
    }
  });
});
