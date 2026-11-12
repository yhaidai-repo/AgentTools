import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { forwardSlashes } from "../shell/forwardSlashes";
import type { ShellResult } from "./models/ShellResult";

export const RUNNER_SECRETS = { DATABASE_URL: "postgres://runner:db-password@db/app", CLAUDE_CODE_OAUTH_TOKEN: "oauth-token-value", ANTHROPIC_API_KEY: "api-key-value", SANDBOX_TOKEN: "sandbox-token-value" };

/** A scratch folder for tests that run real bash and git: the user's home and git config are never read or written (HOME,
 *  USERPROFILE and the system config point into it). */
export class ShellTestScratch {
  readonly root = forwardSlashes(mkdtempSync(join(tmpdir(), "agent-shell-test-")));
  readonly home = this.folder("home");

  /** The environment of Claude Code's own process: the test's own, with the scratch home and the runner's secrets. */
  readonly runnerEnv: NodeJS.ProcessEnv = { ...process.env, HOME: this.home, USERPROFILE: this.home, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(this.home, "gitconfig"), ...RUNNER_SECRETS };

  folder(name: string): string {
    const path = `${this.root}/${name}`;

    mkdirSync(path, { recursive: true });

    return path;
  }

  file(path: string, content: string, mode = 0o644): string {
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, content);
    chmodSync(path, mode);

    return path;
  }

  run(command: string, cwd: string, env: NodeJS.ProcessEnv = this.runnerEnv): ShellResult {
    const result = spawnSync("bash", ["-c", command], { cwd, env, encoding: "utf8" });

    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  }

  /** A repo with one commit and a linked worktree on a new branch, as the runner's cache makes them. */
  worktree(): { cache: string; worktree: string } {
    const cache = this.folder("cache");
    const worktree = `${this.root}/worktree`;
    const identity = "-c user.name=Ada -c user.email=ada@example.test";

    this.run(`git init -q && echo base > base.txt && git add base.txt && git ${identity} commit -qm base`, cache);
    this.run(`git worktree add -q ${worktree} -b feature`, cache);

    return { cache, worktree };
  }

  /** Runs `action` in this process with HOME, USERPROFILE and the git config files pointed into the scratch folder (git() reads the process's), and puts the variables back. */
  async withProcessEnv<T>(action: () => Promise<T>): Promise<T> {
    const names = ["HOME", "USERPROFILE", "GIT_CONFIG_NOSYSTEM", "GIT_CONFIG_GLOBAL"];
    const before = names.map((name) => process.env[name]);

    names.forEach((name) => { process.env[name] = this.runnerEnv[name]; });

    try {
      return await action();
    } finally {
      names.forEach((name, index) => {
        if (before[index] === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = before[index];
        }
      });
    }
  }

  // Read-only folders (the locked control files) keep their entries from being removed until they are writable again.
  dispose(): void {
    if (process.platform !== "win32") {
      spawnSync("chmod", ["-R", "u+w", this.root]);
    }

    rmSync(this.root, { recursive: true, force: true, maxRetries: 3 });
  }
}
