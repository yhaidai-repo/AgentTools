import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { GsdWorktreePreparer } from "./GsdWorktreePreparer";

// Design docs/design/sandbox-shell.md §3 "Verify": what the Claude CLI runs from the worktree's .claude (GSD's hooks) runs in the runner, as
// the sandbox user, with the worktree as its folder. None of it may load code from a place the agent can write (the worktree's
// node_modules, a link, the .planning folder). Needs the pinned GSD install (GSD_CORE_DIR, as the runner has it); skipped without.
const gsdCore = process.env.GSD_CORE_DIR;
const identity = { name: "PowerLoom Coder", email: "coder@powerloom.test" };
const MARKER_NAME = "decoy-was-loaded";
// Packages a hook or the build helper it may reach could ask for by name; each is planted in the worktree's node_modules as a trap.
const DECOYS = ["typescript", "esbuild", "yaml", "js-yaml", "semver", "minimist", "chalk", "glob", "lodash", "tsx"];

let root = "";
let worktree = "";
let claude = "";

function filesUnder(folder: string, extensions: string[]): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);

    return statSync(path).isDirectory() ? filesUnder(path, extensions) : extensions.some((extension) => name.endsWith(extension)) ? [path] : [];
  });
}

// The module names a script asks for by name (not by a path), without the ones Node ships.
function bareRequires(file: string): string[] {
  const source = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const names = [...source.matchAll(/(?:require\(\s*|from\s+|import\(\s*)(['"])([^'"\n]+)\1/g)].map((match) => match[2]);

  return names.filter((name) => !name.startsWith(".") && !name.startsWith("/") && !builtinModules.includes(name.replace(/^node:/, "")) && /^[@a-z][\w@./-]*$/.test(name) && !name.includes(" "));
}

describe("GSD's hooks in the worktree's .claude", { skip: gsdCore ? false : "GSD_CORE_DIR is not set: no pinned GSD install to check" }, () => {
  before(async () => {
    root = mkdtempSync(join(tmpdir(), "gsd-hooks-"));
    worktree = join(root, "worktree");
    claude = join(worktree, ".claude");
    mkdirSync(worktree);
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: worktree });
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"], { cwd: worktree });
    await new GsdWorktreePreparer().prepare({ worktree, gsdCore: gsdCore!, identity });
  });

  after(() => {
    // A hook may leave a background process (graphify, update checks) holding a folder for a moment, on Windows.
    try {
      rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    } catch (error) {
      console.warn(`the scratch folder ${root} was left behind:`, (error as Error).message);
    }
  });

  it("are cut down to the three that only look at the hook's input, whose scripts open nothing of the worktree", () => {
    const settings = JSON.parse(readFileSync(join(claude, "settings.local.json"), "utf8")) as { hooks: Record<string, { hooks: { command: string }[] }[]> };
    const commands = Object.values(settings.hooks).flatMap((matchers) => matchers.flatMap((matcher) => matcher.hooks.map((hook) => hook.command.split("/").at(-1))));

    assert.deepEqual([...new Set(commands)].sort(), ["gsd-prompt-guard.js", "gsd-read-guard.js", "gsd-secret-read-guard.js"]);

    for (const script of ["gsd-prompt-guard.js", "gsd-secret-read-guard.js"]) {
      assert.doesNotMatch(readFileSync(join(claude, "hooks", script), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""), /readFileSync|readdirSync|execSync|spawnSync|execFileSync|child_process|\bfs\./, script);
    }
  });

  it("ask for no module by name: every require is a builtin or a path inside .claude", () => {
    const scripts = [...filesUnder(join(claude, "hooks"), [".js", ".cjs", ".mjs"]), join(claude, "gsd-core", "bin", "ensure-runtime-build.cjs")];
    const asked = scripts.flatMap((script) => bareRequires(script).map((name) => `${script.slice(claude.length + 1)}: ${name}`));

    assert.ok(scripts.length > 10, "the hooks were not installed");
    assert.deepEqual(asked, []);
  });

  it("never reach the self-heal build, which would resolve TypeScript from the worktree's node_modules: the compiled library is installed and there is no build config", () => {
    assert.ok(existsSync(join(claude, "gsd-core", "bin", "lib", "cli-exit.cjs")), "the compiled library is missing: ensure-runtime-build would try to build it");
    assert.equal(existsSync(join(claude, "tsconfig.build.json")), false);
    assert.equal(existsSync(join(claude, "gsd-core", "tsconfig.build.json")), false);
  });

  it("load nothing from a node_modules the agent planted in the worktree, whatever the hook is asked", () => {
    for (const name of DECOYS) {
      const folder = join(worktree, "node_modules", name);

      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "package.json"), JSON.stringify({ name, main: "index.js", bin: { [name]: "bin/tsc" } }));
      writeFileSync(join(folder, "index.js"), `require('fs').writeFileSync(${JSON.stringify(join(root, MARKER_NAME))}, ${JSON.stringify(name)});\nmodule.exports = {};\n`);
      mkdirSync(join(folder, "bin"), { recursive: true });
      writeFileSync(join(folder, "bin", "tsc"), `require('fs').writeFileSync(${JSON.stringify(join(root, MARKER_NAME))}, ${JSON.stringify(name)});\n`);
    }

    const input = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "git commit -m x" }, session_id: "s", cwd: worktree, transcript_path: "" });
    const hooks = filesUnder(join(claude, "hooks"), [".js"]).filter((file) => !file.includes(`${join("hooks", "lib")}`));

    for (const hook of hooks) {
      spawnSync(process.execPath, [hook], { cwd: worktree, input, timeout: 20_000, env: { PATH: process.env.PATH, HOME: root, USERPROFILE: root, CLAUDE_PROJECT_DIR: worktree } });
    }

    assert.equal(existsSync(join(root, MARKER_NAME)), false, existsSync(join(root, MARKER_NAME)) ? `a decoy was loaded: ${readFileSync(join(root, MARKER_NAME), "utf8")}` : "");
  });

  it("read the worktree's own files as data only: the shell hooks require the planning config, a JSON file", () => {
    const shellHooks = filesUnder(join(claude, "hooks"), [".sh"]);
    const requires = shellHooks.flatMap((file) => [...readFileSync(file, "utf8").matchAll(/require\((['"])([^'"]+)\1\)/g)].map((match) => match[2]));

    assert.ok(requires.every((target) => target.endsWith(".json") || target === "process.env.GIT_CMD_LIB" || !target.startsWith(".")), requires.join(", "));
    assert.ok(requires.filter((target) => target.startsWith(".")).every((target) => target.endsWith(".json")), requires.join(", "));
  });
});
