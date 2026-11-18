import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { CheckHost } from "./models/CheckHost";
import { outcomeOfOutput, inSandboxLine } from "./sandboxLine";
import { runChecks } from "./runChecks";

// A real compiler (TypeScript's) on a real git branch: the base has one old warning, the branch moves it down and adds one. The sandbox's wrapper, the parsers and the
// base-against-head comparison run for real; only the sandbox service is replaced by bash in two folders on this machine.
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc").replace(/\\/g, "/");
const CHECK = `node ${tsc} --noEmit --noUnusedLocals --pretty false`;

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, stdio: "pipe" }).toString().trim();
}

function branchWithANewWarning(): { parent: string } {
  const root = mkdtempSync(join(tmpdir(), "review-checks-git-"));
  const repo = join(root, "repo");

  mkdirSync(repo);
  git(repo, "init", "--quiet", "-b", "main");
  writeFileSync(join(repo, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, target: "es2020", module: "commonjs", types: [] }, include: ["*.ts"] }));
  writeFileSync(join(repo, "old.ts"), "export const used = 1;\nconst oldUnused = 2;\n");
  git(repo, "add", ".");
  git(repo, "commit", "--quiet", "-m", "base");
  git(repo, "checkout", "--quiet", "-b", "feature");
  writeFileSync(join(repo, "old.ts"), "// a line the change adds above the old warning\nexport const used = 1;\nconst oldUnused = 2;\n");
  writeFileSync(join(repo, "added.ts"), "export const kept = 1;\nconst addedUnused = 3;\n");
  git(repo, "add", ".");
  git(repo, "commit", "--quiet", "-m", "change");

  const parent = join(root, "trees");

  mkdirSync(parent);
  git(repo, "worktree", "add", "--detach", join(parent, "app"), "feature");
  git(repo, "worktree", "add", "--detach", join(parent, "app-base"), git(repo, "merge-base", "main", "feature"));

  return { parent };
}

function bashInFolders(parent: string): CheckHost {
  return {
    folders: { head: "app", base: "app-base" },
    refresh: async () => null,
    run: async (command, folder, timeoutMs) => {
      const ran = spawnSync("bash", ["--noprofile", "--norc", "-c", inSandboxLine(command)], { cwd: join(parent, folder), encoding: "utf8", timeout: timeoutMs });

      return outcomeOfOutput(ran.stdout ?? "", ran.status, ran.status === null, false);
    },
  };
}

describe("runChecks on a real branch", () => {
  it("reports the warning the branch adds, and not the old one the change only moved", async () => {
    const { parent } = branchWithANewWarning();
    const probe = spawnSync("bash", ["-c", "true"]);

    if (probe.error) {
      return;
    }

    const report = await runChecks({
      host: bashInFolders(parent),
      checks: [{ name: "types", command: CHECK }],
      headFiles: ["old.ts", "added.ts"],
      baseFiles: ["old.ts"],
      renamed: {},
      limits: { commandTimeoutMs: 120_000, totalMs: 240_000, maxFindings: 30, maxFiles: 200 },
      deadline: Date.now() + 240_000,
    });

    assert.deepEqual(report.checks, [{ name: "types", skipped: null, added: 1, truncated: false }]);
    assert.deepEqual(report.findings.map((finding) => [finding.path, finding.line, finding.id, finding.severity]), [["added.ts", 2, "TS6133", "error"]]);
    assert.match(report.findings[0].message, /addedUnused/);
  });
});
