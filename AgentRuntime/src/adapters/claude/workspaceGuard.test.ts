import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolPolicyDecision } from "../../models/ToolPolicyDecision";
import { WORKTREE_SHELL_RULE } from "./worktreeShellRule";
import { isOutside, workspaceGuard } from "./workspaceGuard";

const WINDOWS_FOLDER = "D:\\cache\\vault\\.worktrees\\app\\feature-123";
const LINUX_FOLDER = "/repo-cache/vault/.worktrees/app/feature-123";

async function decide(folder: string, name: string, input: Record<string, unknown>): Promise<ToolPolicyDecision> {
  return workspaceGuard(folder)({ callId: "toolu_1", name, input, taskId: null, agentType: null });
}

describe("workspaceGuard on a Windows folder", () => {
  for (const [name, input] of [
    ["Edit", { file_path: "D:\\cache\\vault\\.worktrees\\app\\feature-123\\src\\a.ts" }],
    ["Edit", { file_path: "d:/CACHE/vault/.worktrees/app/feature-123/src/a.ts" }],
    ["Write", { file_path: "src\\new.ts" }],
    ["Write", { file_path: "src/../docs/notes.md" }],
    ["Write", { file_path: "..feature/x.md" }],
    ["NotebookEdit", { notebook_path: ".planning/spike.ipynb" }],
    ["Bash", { command: "git add -A && git commit -m \"Add totals\"" }],
    ["Bash", { command: "git log --oneline 2>/dev/null | head -5" }],
    ["Bash", { command: "ls /d/cache/vault/.worktrees/app/feature-123/src" }],
    ["Bash", { command: "git log origin/main..HEAD" }],
    ["PowerShell", { command: "dir src > $null" }],
    ["Read", { file_path: "C:\\Users\\me\\notes.md" }],
    ["Bash", { command: "git commit -qam \"fix(01-01): add totals. Mirrors Bug 17831 / PR 4230 on the old app\"" }],
    ["Bash", { command: "git commit -m \"Call the /api endpoint from ~ on\"" }],
    ["Bash", { command: "git log --format=\"%h // %s\" -5" }],
    ["Bash", { command: "git commit -m \"Totals in D:\\cache\\vault\\.worktrees\\app\\feature-123\\src stay\"" }],
    ["Bash", { command: "grep -rn \"a / b\" src" }],
    ["Bash", { command: "ls /d/cache/vault/app/" }],
    ["Bash", { command: "git add ../feature-124" }],
    ["Bash", { command: "cat /tmp/out.txt" }],
    ["Bash", { command: "git -C D:/cache/vault/app status" }],
    ["PowerShell", { command: "type 'C:\\Windows\\x.txt'" }],
    ["Bash", { command: "cat \"/etc/passwd\"" }],
    ["Bash", { command: "grep -rn total \"~/notes\"" }],
    ["Bash", { command: "git commit -m \"Read $HOME/.npmrc first\"" }],
  ] as const) {
    it(`allows ${name} ${JSON.stringify(input)}`, async () => {
      assert.deepEqual(await decide(WINDOWS_FOLDER, name, input), { allow: true });
    });
  }

  for (const [name, input, target] of [
    ["Edit", { file_path: "C:\\Users\\me\\.bashrc" }, "C:\\Users\\me\\.bashrc"],
    ["Write", { file_path: "D:/cache/vault/app/src/a.ts" }, "D:/cache/vault/app/src/a.ts"],
    ["Write", { file_path: "..\\feature-124\\a.ts" }, "..\\feature-124\\a.ts"],
    ["Write", { file_path: "src/../../feature-124/a.ts" }, "src/../../feature-124/a.ts"],
    ["Write", { file_path: "\\\\server\\share\\a.ts" }, "\\\\server\\share\\a.ts"],
    ["Write", { file_path: "~/notes.md" }, "~/notes.md"],
  ] as const) {
    it(`denies ${name} ${JSON.stringify(input)}`, async () => {
      const decision = await decide(WINDOWS_FOLDER, name, input);

      assert.deepEqual(decision, { allow: false, reason: `${name} was blocked: ${target} is outside the run's folder.` });
    });
  }
});

describe("workspaceGuard on a Linux folder", () => {
  it("allows a write inside and denies one outside", async () => {
    assert.deepEqual(await decide(LINUX_FOLDER, "Write", { file_path: `${LINUX_FOLDER}/src/a.ts` }), { allow: true });
    assert.equal((await decide(LINUX_FOLDER, "Write", { file_path: "/repo-cache/vault/.worktrees/app/feature-124/a.ts" })).allow, false);
    assert.equal((await decide(LINUX_FOLDER, "Write", { file_path: "../other/x" })).allow, false);
  });

  it("leaves the paths of a shell command to its sandbox", async () => {
    assert.deepEqual(await decide(LINUX_FOLDER, "Bash", { command: "cat ../other/x /etc/hostname" }), { allow: true });
  });
});

describe("workspaceGuard publishing", () => {
  for (const [command, label] of [
    ["git push", "git push"],
    ["git push origin HEAD:refs/heads/feature/123", "git push"],
    ["git -C . -c http.extraHeader=x push --force", "git push"],
    ["npm test && git push -u origin feature/123", "git push"],
    ["git.exe push", "git push"],
    ["gh pr create --fill", "gh pr"],
    ["gh pr merge 12", "gh pr"],
    ["az repos pr create --title x", "az repos pr"],
    ["git fetch origin", "git fetch"],
    ["git pull", "git pull"],
    ["git clone https://dev.azure.com/org/app", "git clone"],
    ["git remote add other https://x", "git remote"],
    ["git -C . -c http.extraHeader=x fetch --all", "git fetch"],
    ["git status && git remote -v", "git remote"],
    ["echo $(git push origin HEAD)", "git push"],
  ] as const) {
    it(`denies ${command}`, async () => {
      const decision = await decide(WINDOWS_FOLDER, "Bash", { command });

      assert.deepEqual(decision, { allow: false, reason: `Bash was blocked: ${label} is not allowed; commit locally and leave publishing to a person.` });
    });
  }

  for (const command of ["git commit -m \"push the button\"", "git status", "git commit -m \"git fetch is slow\"", "git -C remote status", "git log --grep=remote", "git config --get remote.origin.url"]) {
    it(`allows ${command}`, async () => {
      assert.deepEqual(await decide(WINDOWS_FOLDER, "Bash", { command }), { allow: true });
    });
  }

  it("keeps the push reason for git push inside a pipeline", async () => {
    const decision = await decide(WINDOWS_FOLDER, "Bash", { command: "git commit -m x && git push" });

    assert.match(decision.allow ? "" : decision.reason, /git push is not allowed/);
  });
});

describe("workspaceGuard shell", () => {
  it("tells the agent what the shell is, in the words of the contract", () => {
    assert.match(WORKTREE_SHELL_RULE, /runs in your own sandbox: any program, with no network and no runner secrets/);
    assert.match(WORKTREE_SHELL_RULE, /publishing is a person's step/);
  });

  for (const command of [
    "git commit -m \"Add totals; fix rounding | tests\"",
    "git -C . commit -m x",
    "git -C . -c core.autocrlf=false commit -m x",
    "git -c core.hooksPath=/tmp/evil commit -m x",
    "git '-c' core.hooksPath=/tmp/evil commit -m x",
    "git --config-env=core.hooksPath=EVIL commit -m x",
    "git --exec-path=/tmp/evil status",
    "git config user.name x",
    "git config --add core.fsmonitor /tmp/evil",
    "git init -q",
    "git init-db --template=tpl",
    "git apply p.diff",
    "git checkout-index -a",
    "git update-index --chmod=+x a.sh",
    "git hash-object -w f",
    "git update-ref refs/heads/x HEAD",
    "git bisect run ./evil.sh",
    "git rebase --exec ./evil.sh HEAD~2",
    "git difftool -x ./evil.sh",
    "git submodule foreach ./evil.sh",
    "git filter-branch --tree-filter ./evil.sh",
    "git bundle create out.bundle HEAD",
    "git archive -o out.tar HEAD",
    "git format-patch -1 -o out",
    "git log --output=out.txt",
    "git worktree add -q w2 -b w2",
    "git worktree remove --force .",
    "git worktree prune",
    "git checkout -- .claude/settings.json",
    "git mv a.txt .git",
    "git rm .claude/hooks/x.js",
    "git status \"$(dotnet test)\"",
    "git status \\\" ; rm -f x ; \\\"",
    "cat $(echo /proc/1/environ)",
    "cat `echo x`",
    "x=1; echo $x",
    "cat a.txt > b.txt",
    "env > out.txt",
    "cat mine.json >&out.txt",
    "node -e \"console.log(process.env.HOME)\"",
    "node scripts/build.js",
    "node D:/cache/vault/.worktrees/app/feature-123/.claude/gsd-core/bin/gsd-tools.cjs init plan-phase 1",
    "node \"$HOME/.codex/gsd-core/bin/gsd-tools.cjs\" state load",
    "npx gsd-core --version",
    "npx --yes prettier --check src",
    "python3 x.py",
    "find . -name x -delete",
    "find . -name '*.log' -exec rm {} +",
    "find . -fls out.txt",
    "rg --pre ./evil.sh x",
    "grep -r x /",
    "ls /",
    "cd src && dotnet test",
    "cat $HOME/.npmrc",
    "cat ~/x ../y",
    "git log | xargs echo",
    "git status & sh x.sh",
    "pwd",
  ]) {
    it(`allows ${JSON.stringify(command)}: it runs in the sandbox`, async () => {
      assert.deepEqual(await decide(WINDOWS_FOLDER, "Bash", { command }), { allow: true });
    });
  }
});

describe("isOutside", () => {
  it("treats the folder itself as inside", () => {
    assert.equal(isOutside(WINDOWS_FOLDER, WINDOWS_FOLDER), false);
    assert.equal(isOutside(WINDOWS_FOLDER, "."), false);
  });

  it("compares Windows paths without regard to case or slash", () => {
    assert.equal(isOutside(WINDOWS_FOLDER, "D:/Cache/Vault/.Worktrees/App/Feature-123/a"), false);
  });

  it("puts a path on another drive outside", () => {
    assert.equal(isOutside(WINDOWS_FOLDER, "E:\\cache\\vault\\.worktrees\\app\\feature-123"), true);
  });
});

describe("workspaceGuard control files", () => {
  const folder = "/repo-cache/v/.worktrees/app/feature-1";

  for (const target of [".git", ".git/config", "src/.git", ".GIT", ".git.", ".claude/settings.json", ".claude/settings.local.json", ".claude/hooks/gsd-hook.js", ".claude/gsd-core/bin/gsd-tools.cjs", ".codex/config.toml", ".mcp.json", "docs/.mcp.json", "sub/.claude/skills/x/SKILL.md", "sub/.claude/agents/x.md", "sub/.claude/settings.json", ".claude/./skills/x", ".claude//skills/x", ".CLAUDE/Skills/x", ".mcp.json.", ".mcp.json ", ".mcp.json::$DATA", ".claude/settings.json::$DATA", ".config-snapshots/abc.json", "cache/.config-snapshots", ".claude/agents/x.md", ".claude/skills/x/SKILL.md", `${folder}/.git`, "src/../.git"]) {
    for (const name of ["Write", "Edit"]) {
      it(`denies ${name} on ${target}`, async () => {
        const decision = await decide(folder, name, { file_path: target });

        assert.equal(decision.allow, false);
        assert.match(decision.allow ? "" : decision.reason, /is a control file of the run/);
      });
    }
  }

  it("denies NotebookEdit on a control file", async () => {
    assert.equal((await decide(folder, "NotebookEdit", { notebook_path: ".git" })).allow, false);
  });

  for (const target of ["src/a.ts", ".gitignore", ".github/workflows/ci.yml", ".claude/CLAUDE.md", ".claude/commands/gsd-plan.md", ".planning/config.json", "docs/.gitkeep", "src/legit.git.md", ".claude/commands/x.md"]) {
    it(`allows Write on ${target}`, async () => {
      assert.deepEqual(await decide(folder, "Write", { file_path: target }), { allow: true });
    });
  }
});
