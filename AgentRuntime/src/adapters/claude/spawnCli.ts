import { spawn } from "node:child_process";
import { lchownSync, lstatSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SpawnOptions, SpawnedProcess } from "@anthropic-ai/claude-agent-sdk";
import { SANDBOX_GID, SANDBOX_UID } from "../../repos/sandboxOwnership";

const CLI_HOME_NAME = "agenttools-cli-home";

type SpawnCli = (options: SpawnOptions) => SpawnedProcess;

/** How the Claude CLI is started. The runner is root and holds every secret; the CLI is the agent's own process (its tools read and
 *  write files for the agent), so it runs as the sandbox's user instead: a symlink it follows to the runner's `/proc/1/environ` or its
 *  root-owned files gets "permission denied". Null where the runner is not root on Linux (development): the SDK starts it as it is. */
export function cliSpawner(): SpawnCli | null {
  return canDropRights() ? spawnAsSandboxUser : null;
}

function canDropRights(): boolean {
  return process.platform === "linux" && process.getuid?.() === 0;
}

// The CLI's stderr goes to the runner's own (the SDK reads none of a custom spawner's); its home is a folder of its own, as /root is not its.
function spawnAsSandboxUser(options: SpawnOptions): SpawnedProcess {
  const home = cliHome();

  return spawn(options.command, options.args, { cwd: options.cwd, env: { ...options.env, HOME: home }, signal: options.signal, stdio: ["pipe", "pipe", "inherit"], uid: SANDBOX_UID, gid: SANDBOX_GID }) as unknown as SpawnedProcess;
}

// /tmp is shared with the sandbox user, who could plant a link at the folder's name: a link is removed (never followed), and the owner is changed on the
// entry itself, so a link planted after the check only changes the link.
function cliHome(): string {
  const home = join(tmpdir(), CLI_HOME_NAME);

  const existing = lstatSync(home, { throwIfNoEntry: false });

  if (existing !== undefined && !existing.isDirectory()) {
    rmSync(home, { force: true });
  }

  mkdirSync(home, { recursive: true, mode: 0o700 });
  lchownSync(home, SANDBOX_UID, SANDBOX_GID);

  return home;
}
