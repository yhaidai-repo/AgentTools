import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { codexGsdRolesSection } from "./codexGsdRolesSection";
import { GsdWorktreePreparer } from "./GsdWorktreePreparer";

const gsdCore = process.env.GSD_CORE_DIR;
const CORE_ROLES = ["gsd-phase-researcher", "gsd-planner", "gsd-plan-checker", "gsd-executor", "gsd-verifier"];

function listedRoles(section: string): { role: string; file: string }[] {
  return [...section.matchAll(/^- (gsd-[a-z0-9-]+): (\S+)$/gm)].map(([, role, file]) => ({ role, file }));
}

describe("how a Codex run is told to start GSD's roles", () => {
  let worktree: string;

  beforeEach(async () => {
    worktree = await mkdtemp(join(tmpdir(), "codex-gsd-roles-"));
  });

  afterEach(async () => {
    await rm(worktree, { recursive: true, force: true });
  });

  it("lists each role file of the install, and nothing else of its agents folder", async () => {
    const agents = join(worktree, ".codex", "agents");

    await mkdir(join(agents, "gsd-folder.toml"), { recursive: true });
    await Promise.all(["gsd-planner.toml", "gsd-executor.toml", "gsd-planner.md", "gsd-planner.compact.md", "other.toml", "gsd-Odd Name.toml"].map((name) => writeFile(join(agents, name), "x")));

    const section = await codexGsdRolesSection(worktree);

    assert.deepEqual(listedRoles(section), [
      { role: "gsd-executor", file: ".codex/agents/gsd-executor.toml" },
      { role: "gsd-planner", file: ".codex/agents/gsd-planner.toml" },
    ]);
    assert.match(section, /# GSD roles on Codex/);
    assert.match(section, /Call `spawn_agent` with `fork_turns: "none"`/);
    assert.match(section, /Call `wait_agent` until that sub-agent's `FINAL_ANSWER` arrives/);
    assert.match(section, /not a failure or a reduced fallback: don't call `failure_report`/);
  });

  it("says nothing when the worktree has no role files", async () => {
    const warn = console.warn;
    const lines: string[] = [];

    console.warn = (line: string) => lines.push(line);

    try {
      assert.equal(await codexGsdRolesSection(worktree), "");
    } finally {
      console.warn = warn;
    }

    assert.match(lines.join("\n"), /no GSD role files/);
  });

  it("names files that the pinned GSD install puts in a prepared worktree", { skip: gsdCore ? false : "GSD_CORE_DIR is not set: no pinned GSD install" }, async () => {
    execFileSync("git", ["init", "-q"], { cwd: worktree });
    await new GsdWorktreePreparer().prepare({ worktree, gsdCore: gsdCore!, identity: { name: "t", email: "t@t" }, runtime: "codex" });

    const roles = listedRoles(await codexGsdRolesSection(worktree));
    const found = await Promise.all(roles.map(async ({ file }) => (await stat(join(worktree, file))).isFile()));

    assert.deepEqual(CORE_ROLES.filter((role) => !roles.some((listed) => listed.role === role)), []);
    assert.equal(found.every(Boolean), true);
  });
});
