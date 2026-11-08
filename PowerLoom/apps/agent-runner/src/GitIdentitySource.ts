import { execFile } from "node:child_process";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import type { RepoRef } from "@agenttools/runtime";
import type { GitIdentity } from "./models/GitIdentity";
import type { WorkspaceIdentities } from "./models/WorkspaceIdentities";

const run = promisify(execFile);

type PartialIdentity = Partial<GitIdentity>;

// The user's own git identity, never one made up for the agents: the source repo's user.name and user.email (a local
// repository is cloned from a folder, whose .git/config the user set), else the user's global git config, which compose
// mounts read-only into the runner. Each value falls back on its own, as git does. The files are only read: `--file` takes
// no includes, hooks or signing settings along, so the mounted Windows config can't change how the runner's git behaves.
export class GitIdentitySource implements WorkspaceIdentities {
  constructor(private readonly globalConfig: string | null) {}

  async of(repo: RepoRef): Promise<GitIdentity | null> {
    const own = await identityIn(sourceConfigOf(repo));
    const global = await identityIn(this.globalConfig);
    const name = own.name ?? global.name;
    const email = own.email ?? global.email;

    return name && email ? { name, email } : null;
  }
}

// A remote repository has no config of the user's; only a clone from a local folder does.
function sourceConfigOf(repo: RepoRef): string | null {
  return isAbsolute(repo.remoteUrl) ? join(repo.remoteUrl, ".git", "config") : null;
}

async function identityIn(file: string | null): Promise<PartialIdentity> {
  if (!file) {
    return {};
  }

  return { name: await valueIn(file, "user.name"), email: await valueIn(file, "user.email") };
}

// Undefined when the file is missing or unreadable or lacks the key (git exits 1 or 128 then).
async function valueIn(file: string, key: string): Promise<string | undefined> {
  try {
    const { stdout } = await run("git", ["config", "--file", file, "--get", key]);

    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}
