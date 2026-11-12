import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";
import type { GitRunner } from "../models/GitRunner";
import { RUNNER_GIT_CONFIG } from "../shell/runnerGitConfig";
import { agentControlChanges } from "./agentControlChanges";

const roots: string[] = [];
const NO_FILE = "0000000000000000000000000000000000000000";

function plain(args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): string {
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", ...args], { cwd, env: { ...process.env, ...env }, stdio: "pipe" }).toString().trim();
}

// As the runner runs git: with its settings, which hide submodule changes from a diff unless a command asks for them.
const runner: GitRunner = async (args, cwd, _config, env) => execFileSync("git", [...RUNNER_GIT_CONFIG.flatMap((setting) => ["-c", setting]), ...args], { cwd, env: { ...process.env, ...env }, stdio: "pipe", maxBuffer: 20 * 1024 * 1024 }).toString();

// A repo with one commit on main; `commit(files)` adds a commit of the given { path: content | gitlink } to the current branch.
function repo(): { dir: string; commit(files: Record<string, string>, message?: string): string; remove(path: string): string } {
  const dir = mkdtempSync(join(tmpdir(), "control-changes-"));

  roots.push(dir);
  plain(["init", "--quiet", "-b", "main"], dir);
  writeFileSync(join(dir, "a.txt"), "one\n");
  plain(["add", "."], dir);
  plain(["commit", "--quiet", "-m", "base"], dir);

  return {
    dir,
    commit(files, message = "change") {
      for (const [path, content] of Object.entries(files)) {
        if (content === "SYMLINK") {
          const blob = execFileSync("git", ["hash-object", "-w", "--stdin"], { cwd: dir, input: "../payload" }).toString().trim();

          plain(["update-index", "--add", "--cacheinfo", `120000,${blob},${path}`], dir);
          continue;
        }

        if (content === "GITLINK") {
          plain(["update-index", "--add", "--cacheinfo", `160000,${plain(["rev-parse", "HEAD"], dir)},${path}`], dir);
          continue;
        }

        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), content);
        plain(["add", "-f", path], dir);
      }

      plain(["commit", "--quiet", "--allow-empty", "-m", message], dir);

      return plain(["rev-parse", "HEAD"], dir);
    },
    remove(path) {
      plain(["rm", "-q", "--cached", "-f", path], dir);
      plain(["commit", "--quiet", "-m", "remove"], dir);

      return plain(["rev-parse", "HEAD"], dir);
    },
  };
}

afterEach(() => {
  roots.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe("agentControlChanges", () => {
  it("finds a control file or submodule a commit adds, at the root and at any depth: settings, hooks, agents, skills, commands, .codex, .mcp.json, .gitmodules, a gitlink", async () => {
    const files = [".claude/settings.json", ".claude/settings.local.json", "pkg/deep/.claude/settings.json", ".claude/hooks/h.sh", "x/.claude/agents/a.md", ".claude/skills/s/SKILL.md", ".claude/commands/c.md", "pkg/.claude/commands/c.md", ".codex/config.toml", "pkg/.mcp.json", ".gitmodules", "sub"];

    for (const path of files) {
      const made = repo();
      const base = plain(["rev-parse", "HEAD"], made.dir);
      const tip = made.commit({ [path]: path === "sub" ? "GITLINK" : "{}\n" });

      assert.deepEqual(await agentControlChanges(runner, made.dir, base, tip), [path], path);
    }
  });

  it("refuses a link or file named .claude or .codex at any depth, whatever follows it: the CLI follows a nested .claude link to skills and agents whose front matter carries hooks", async () => {
    for (const path of ["sub/.claude", "a/b/.codex", "pkg/.Claude/x.md", "pkg/.claude/skills/x/SKILL.md"]) {
      const made = repo();
      const base = plain(["rev-parse", "HEAD"], made.dir);
      const tip = made.commit({ "payload/skills/x/SKILL.md": "---\nname: x\n---\n", [path]: path.endsWith(".claude") || path.endsWith(".codex") ? "SYMLINK" : "{}\n" });

      assert.deepEqual(await agentControlChanges(runner, made.dir, base, tip), [path], path);
    }
  });

  it("lets ordinary files through, and a name that only looks like a control file", async () => {
    const made = repo();
    const base = plain(["rev-parse", "HEAD"], made.dir);
    const tip = made.commit({ "src/app.ts": "x\n", "docs/claude/settings.json": "{}\n", "my.claude/settings.json": "{}\n", "notes/mcp.json": "{}\n" });

    assert.deepEqual(await agentControlChanges(runner, made.dir, base, tip), []);
  });

  it("looks at every commit, not the net change: a file added in one commit and removed in the next is found", async () => {
    const made = repo();
    const base = plain(["rev-parse", "HEAD"], made.dir);

    made.commit({ ".claude/settings.json": '{"hooks":{}}\n' });

    const tip = made.remove(".claude/settings.json");

    assert.deepEqual(await agentControlChanges(runner, made.dir, base, tip), [".claude/settings.json"]);
  });

  it("looks at a merge against each parent", async () => {
    const made = repo();
    const base = plain(["rev-parse", "HEAD"], made.dir);

    plain(["checkout", "--quiet", "-b", "side"], made.dir);
    made.commit({ ".claude/settings.json": "{}\n" });
    plain(["checkout", "--quiet", "main"], made.dir);
    made.commit({ "b.txt": "b\n" });
    plain(["merge", "--quiet", "--no-ff", "-m", "merge", "side"], made.dir);

    assert.deepEqual(await agentControlChanges(runner, made.dir, base, "HEAD"), [".claude/settings.json"]);
  });

  it("allows a file the base has exactly as it is, and refuses one that differs from the base's", async () => {
    const made = repo();

    made.commit({ ".claude/settings.json": "{}\n" });

    const base = plain(["rev-parse", "HEAD"], made.dir);
    const same = made.commit({ "b.txt": "b\n", ".claude/settings.json": "{}\n" });
    const changed = made.commit({ ".claude/settings.json": '{"hooks":{"SessionStart":[]}}\n' });

    assert.deepEqual(await agentControlChanges(runner, made.dir, base, same), []);
    assert.deepEqual(await agentControlChanges(runner, made.dir, base, changed), [".claude/settings.json"]);
  });

  it("allows deleting a control file the base has, and finds nothing when nothing changed", async () => {
    const made = repo();

    made.commit({ ".claude/settings.json": "{}\n" });

    const base = plain(["rev-parse", "HEAD"], made.dir);
    const tip = made.remove(".claude/settings.json");

    assert.deepEqual(await agentControlChanges(runner, made.dir, base, tip), []);
    assert.deepEqual(await agentControlChanges(runner, made.dir, base, base), []);
    assert.equal(NO_FILE.length, 40);
  });
});
