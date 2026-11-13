import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolPolicyDecision } from "../../models/ToolPolicyDecision";
import { WORKTREE_SHELL_RULE, shellRefusal } from "./shellAllowlist";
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
    ["Bash", { command: "ls /d/cache/vault/app/" }, "/d/cache/vault/app/"],
    ["Bash", { command: "git add ../feature-124" }, "../feature-124"],
    ["Bash", { command: "cat /tmp/out.txt" }, "/tmp/out.txt"],
    ["Bash", { command: "git -C D:/cache/vault/app status" }, "D:/cache/vault/app"],
    ["PowerShell", { command: "type 'C:\\Windows\\x.txt'" }, "C:\\Windows\\x.txt"],
    ["Bash", { command: "cat \"/etc/passwd\"" }, "/etc/passwd"],
    ["Bash", { command: "cat \"/c/Program Files/x.txt\"" }, "/c/Program"],
    ["Bash", { command: "cat '/etc/my notes.txt'" }, "/etc/my"],
    ["Bash", { command: "grep -rn total \"~/notes\"" }, "~/notes"],
    ["Bash", { command: "git commit -m \"Copy from ../feature-124/a.ts\"" }, "../feature-124/a.ts"],
    ["Bash", { command: "git commit -m \"Read $HOME/.npmrc first\"" }, "$HOME/.npmrc"],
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
    assert.equal((await decide(LINUX_FOLDER, "Write", { file_path: "/etc/hosts" })).allow, false);
    assert.equal((await decide(LINUX_FOLDER, "Bash", { command: "cat ../other/x" })).allow, false);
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
  ] as const) {
    it(`denies ${command}`, async () => {
      const decision = await decide(WINDOWS_FOLDER, "Bash", { command });

      assert.deepEqual(decision, { allow: false, reason: `Bash was blocked: ${label} is not allowed; commit locally and leave publishing to a person.` });
    });
  }

  for (const command of ["git commit -m \"push the button\"", "git status"]) {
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
  const sandboxReason = `is not allowed in the worktree's shell. ${WORKTREE_SHELL_RULE}`;

  for (const command of [
    "git commit -m \"Add totals; fix rounding | tests\"",
    "git -C . commit -m x",
    "git config --get user.name",
    "git config user.name",
    "git config --get-regexp ^user",
    "git config --list --show-origin",
    "git log 2>&1 | head -5",
    "git status > /dev/null",
    "git status &>/dev/null",
    "git log >&2",
    "git config -lz",
    "git config --null --list",
    "git config get user.name",
    "git config list",
    "git worktree add -q w2 -b w2",
    "git worktree list",
    "git commit -m \"Add totals -> rounding\"",
    "git log --format=\"%h %s\" -5",
    "git commit -m \"$(cat <<'EOF'\nAdd totals\n\nSecond line\nEOF\n)\"",
    "git add -A && git commit -m x && git log -1",
    "node D:/cache/vault/.worktrees/app/feature-123/.claude/gsd-core/bin/gsd-tools.cjs init plan-phase 1",
    "node \".claude/gsd-core/bin/gsd-tools.cjs\" state load",
    "npx gsd-core --version",
    "rg -n total src | head -20",
    "find src -name \"*.ts\" | wc -l",
    "pwd",
  ]) {
    it(`allows ${JSON.stringify(command)}`, async () => {
      assert.deepEqual(await decide(WINDOWS_FOLDER, "Bash", { command }), { allow: true });
    });
  }

  for (const [command, word] of [
    ["dotnet test", "dotnet"],
    ["git status && dotnet build", "dotnet"],
    ["git log | xargs rm", "xargs"],
    ["npm test", "npm"],
    ["git fetch origin", "git"],
    ["git pull", "git"],
    ["git clone https://dev.azure.com/org/app", "git"],
    ["git remote add other https://x", "git"],
    ["git -C . -c core.autocrlf=false commit -m x", "git"],
    ["git -c core.hooksPath=/tmp/evil commit -m x", "git"],
    ["git '-c' core.hooksPath=/tmp/evil commit -m x", "git"],
    ["git --config-env=core.hooksPath=EVIL commit -m x", "git"],
    ["git --exec-path=/tmp/evil status", "git"],
    ["git 'commit' -m x", "git"],
    ["git config user.name x", "git"],
    ["git config --add core.fsmonitor /tmp/evil", "git"],
    ["git config --get-all x --unset y", "git"],
    ["git 'config' --get x", "git"],
    ["git config --file .git/config --get x", "git"],
    ["git update-index --chmod=+x a.sh", "git"],
    ["git config --comment --list log.showSignature true", "git"],
    ["git config set --comment --get gpg.format ssh", "git"],
    ["git config set --value --list alias.st ./x", "git"],
    ["git config --default --get x y", "git"],
    ["git config --type --get bool x", "git"],
    ["git config set gpg.format ssh", "git"],
    ["git config unset gpg.format", "git"],
    ["git config edit", "git"],
    ["git config --get x y", "git"],
    ["git config --list x", "git"],
    ["git config --get-regexp ^user --unset-all", "git"],
    ["git status & sh x.sh", "sh"],
    ["git show HEAD:x > .git", "git"],
    ["git show HEAD:x >> .claude/settings.json", "git"],
    ["cat a.txt 1> b.txt", "cat"],
    ["git log --output=.git", "git"],
    ["git log --output .git", "git"],
    ["git log '--output=.git'", "git"],
    ["git diff \"--output=.git\"", "git"],
    ["git bundle create out.bundle HEAD", "git"],
    ["git archive -o out.tar HEAD", "git"],
    ["git format-patch -1 -o out", "git"],
    ["find . -fls out.txt", "find"],
    ["rg --pre ./evil.sh x", "rg"],
    ["cat $HOME/.npmrc", "cat"],
    ["git config user.name$IFS.evil", "git"],
    ["git config core.hooksPath$IFS$PWD", "git"],
    ["find .$IFS-fls$IFS.x", "find"],
    ["find a$IFS-exec$IFS/bin/sh$IFS{}$IFS+", "find"],
    ["grep -r x$IFS/", "grep"],
    ["cat a.txt$IFS/proc/1/environ", "cat"],
    ["cat a.txt${IFS}/proc/1/environ", "cat"],
    ["cat $'a'", "cat"],
    ["cat mine.json >&.claude/settings.json", "cat"],
    ["cat mine.json &>.claude/settings.json", "cat"],
    ["cat mine.json >&out.txt", "cat"],
    ["cat mine.json &>>out.txt", "cat"],
    ["git config get user.name x", "git"],
    ["git config list x", "git"],
    ["git config get set", "git"],
    ["git worktree remove --force .", "git"],
    ["git worktree prune", "git"],
    ["git worktree lock .", "git"],
    ["git worktree move a b", "git"],
    ["git init -q", "git"],
    ["git -C . init", "git"],
    ["git init-db --template=tpl", "git"],
    ["grep -ra DATABASE_URL /", "grep"],
    ["ls /", "ls"],
    ["cat a.txt > b.txt", "cat"],
    ["find . -name x -delete", "find"],
    ["git status \"$(dotnet test)\"", "git"],
    ["cd src", "cd"],
    ["node scripts/build.js", "node"],
  ] as const) {
    it(`denies ${JSON.stringify(command)} and points to the sandbox`, async () => {
      const decision = await decide(WINDOWS_FOLDER, "Bash", { command });

      assert.deepEqual(decision, { allow: false, reason: `Bash was blocked: ${word} ${sandboxReason}` });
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

describe("shell parser bypasses", () => {
  const NL = "\n";
  const commit = (body: string, tail = "") => `git commit -m "$(cat <<'EOF'${NL}${body}${NL}EOF${NL})"${tail}`;

  for (const command of [
    'git status \\"; rm -f .git; #"',
    "git log \\'; id #'",
    "git log 'x'\\''; id #'",
    'ls \\" ; node -e 1 ; \\"',
    "git status \\\\",
    commit("msg", " ; id"),
    commit("msg", "$(id)"),
    `git commit -m "$(cat <<'EOF'${NL}msg${NL}EOF${NL}id > /tmp/pwn${NL})"`,
    `git commit -m "$(cat <<'EOF'${NL}msg${NL}EOF${NL}cp evil.json .mcp.json${NL})"`,
    `git commit -m "$(cat <<X${NL}X${NL}cat /proc/1/environ)"`,
    `git commit -m "$(cat <<'EOF'${NL}msg${NL}EOF)"`,
    `git commit -m "$(cat <<'EOF'${NL}msg${NL}EOFX${NL}id${NL})"`,
    "git checkout HEAD~1 -- .mcp.json",
    "git checkout -- .claude/settings.json",
    "git restore --source=HEAD~1 .mcp.json",
    "git restore -s HEAD~1 -- .claude/skills/x/SKILL.md",
    "git mv docs/x.json .mcp.json",
    "git mv -f x.json .claude/settings.json",
    "git mv x.json sub/.claude/agents/x.md",
    "git rm .claude/hooks/x.js",
    "git reset HEAD~1 -- .codex/config.toml",
    "git apply p.diff",
    "git checkout-index -f -a --prefix=.claude/skills/",
    "git checkout-index -a",
    "git log --outpu=x",
    "git log --out=x",
    "git log --ou=x",
    "git diff --output x",
    "git mv a.txt .git",
    "git checkout -- .config-snapshots/x.json",
  ]) {
    it(`refuses ${JSON.stringify(command)}`, () => {
      assert.notEqual(shellRefusal(command), null);
    });
  }

  for (const command of [
    commit("feat: add `foo` helper"),
    commit("feat: support $(x) syntax"),
    commit('fix: 12" monitor and "quoted" words'),
    commit("fix: a -> b"),
    commit("fix: costs $5 and C:\\temp\\x"),
    commit("fix: it's done"),
    `${commit("feat: x")} && git log --oneline -1`,
    "git commit -m 'fix: costs $5'",
    'git commit -m "fix: costs \\$5"',
    'git log --format="%h %s"',
    "git checkout -b feature/x",
    "git checkout main -- src/a.ts",
    "git restore --staged src/a.ts",
    "git mv src/a.ts src/b.ts",
    "git stash",
    "git reset --soft HEAD~1",
    "git rm src/old.ts",
    "git switch -c x",
    "git log --oneline --format=%H",
    "git diff --stat --no-color",
  ]) {
    it(`allows ${JSON.stringify(command)}`, () => {
      assert.equal(shellRefusal(command), null);
    });
  }
});
