import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { networkEnv, withShellEnvironment, type AgentExtensions } from "@agenttools/runtime";
import { codexGsdExtensions } from "./codexGsdExtensions";
import { gsdExtensions } from "./gsdExtensions";
import { restrictGsdHooks } from "./gsdHookAllowlist";
import { runtimeConfig } from "./gsdRuntimeConfig";
import { PLANNING_FOLDER, createPlanningFolder, ignoreFolderContents, writePlanningConfig, writeSeedFiles } from "./gsdWorktreeFiles";
import type { GitIdentity } from "./models/GitIdentity";
import type { GitIdentityEnv } from "./models/GitIdentityEnv";
import type { GsdRuntime } from "./models/GsdRuntime";
import type { GsdWorktreeOptions } from "./models/GsdWorktreeOptions";

const run = promisify(execFile);

export const GSD_CORE_VERSION = "1.19.0";

// Both runtimes: a PBI's planning and implementation runs share one worktree and may run on different providers.
const INSTALL_ARGS = ["--local", "--claude", "--codex", "--relative-includes", "--no-legacy-cleanup"];

// Prepares a per-PBI git worktree for GSD before the first GSD command. Every step is local to the worktree (nothing is
// written to the main repository's .git) and safe to repeat.
// The run does not load the worktree's `.claude` or `.codex` (no project setting source for Claude, a working folder of the runner's own for Codex: a folder
// the agent can write could name a hook the CLI runs): it is given the installer's commands, agents, hooks and permissions, or its skills, explicitly (extensionsOf).
export class GsdWorktreePreparer {
  /** Returns the environment the run's processes need so GSD's commits carry the run's identity. */
  async prepare(options: GsdWorktreeOptions): Promise<GitIdentityEnv> {
    const worktree = resolve(options.worktree);

    await this.requirePinnedGsdCore(options.gsdCore);
    this.requireIdentity(options.identity);

    // Without its own .planning/, gsd-tools.cjs remaps every command to the MAIN checkout (resolveMainWorktreeCwd).
    await createPlanningFolder(worktree);

    // The run's settings (model profiles) with commit_docs off, which keeps GSD from committing planning docs into the
    // PBI branch; then the files the run starts from.
    const config = runtimeConfig(options.seed?.config ?? {}, options.runtime ?? "claude");

    await writePlanningConfig(worktree, config.seed, config.removed);
    await writeSeedFiles(worktree, options.seed?.files ?? []);

    // info/exclude is read from the shared git dir only, so a nested .gitignore is the per-worktree way. It does not
    // cover tracked files: a tracked .claude/CLAUDE.md is still committed when changed.
    await ignoreFolderContents(worktree, PLANNING_FOLDER);
    await ignoreFolderContents(worktree, ".claude");
    await ignoreFolderContents(worktree, ".codex");
    await this.installGsd(worktree, options.gsdCore);
    await restrictGsdHooks(worktree);
    // In .claude/, which the run's sandbox mounts read-only and its user doesn't own.
    await writeSeedFiles(worktree, options.seed?.controlFiles ?? [], ".claude");

    return identityEnv(options.identity);
  }

  /** What a GSD run is given in place of the worktree's own commands, agents, skills and settings (see gsdExtensions and codexGsdExtensions); read right after prepare. */
  extensionsOf(worktree: string, runtime: GsdRuntime = "claude"): Promise<AgentExtensions> {
    return runtime === "codex" ? codexGsdExtensions(resolve(worktree)) : gsdExtensions(resolve(worktree));
  }

  private async installGsd(worktree: string, gsdCore: string): Promise<void> {
    // The installer is GSD's code; it runs with the minimal environment of an agent's shell (and a temp home) and not the runner's,
    // plus the network settings (proxy, CA certificates, npm's cache) a download behind a proxy needs.
    await withShellEnvironment((env) => run(process.execPath, [join(gsdCore, "bin", "install.js"), ...INSTALL_ARGS], { cwd: worktree, env }), {}, process.env, networkEnv(process.env));
  }

  private requireIdentity(identity: GitIdentity): void {
    if (!identity.name.trim() || !identity.email.trim()) {
      throw new Error("The run's commit identity needs a name and an email.");
    }
  }

  private async requirePinnedGsdCore(gsdCore: string): Promise<void> {
    const manifest = JSON.parse(await readFile(join(gsdCore, "package.json"), "utf8")) as { version?: string };

    if (manifest.version !== GSD_CORE_VERSION) {
      throw new Error(`@opengsd/gsd-core ${GSD_CORE_VERSION} is required, found ${manifest.version ?? "unknown"} in ${gsdCore}.`);
    }
  }
}

export function identityEnv({ name, email }: GitIdentity): GitIdentityEnv {
  return { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email };
}
