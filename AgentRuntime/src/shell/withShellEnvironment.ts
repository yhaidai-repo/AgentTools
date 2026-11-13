import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { forwardSlashes } from "./forwardSlashes";
import { shellEnvironment } from "./shellEnvironment";

const HOME_PREFIX = "agenttools-process-";

/** Runs `action` with the minimal environment of an agent's shell, plus the runner's PATH (the tool is started by the runner,
 *  not by Claude Code's shell), for a process the runner starts in a worktree: the worktree's own scripts (GSD's tool) are
 *  code the agent's shell could have changed, so they must not run with the runner's secrets. The temp home is removed after.
 *  `inherited` is what the caller passes on besides (a download's proxy and CA settings). */
export async function withShellEnvironment<T>(action: (env: Record<string, string>) => Promise<T>, runEnv: Record<string, string> = {}, runnerEnv: NodeJS.ProcessEnv = process.env, inherited: Record<string, string> = {}): Promise<T> {
  const root = tmpdir();
  const home = mkdtempSync(join(root, HOME_PREFIX));

  try {
    const env = shellEnvironment(runnerEnv, runEnv, forwardSlashes(home), forwardSlashes(root));

    return await action({ ...env, ...inherited, ...(runnerEnv.PATH ? { PATH: runnerEnv.PATH } : {}) });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
