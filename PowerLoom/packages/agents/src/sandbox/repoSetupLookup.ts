import { repoFolderName } from "../repos/agentRepos";
import type { SandboxAccess } from "./models/SandboxAccess";

/** The catalogue names of the sibling repos a repo's solutions reference next to it, none for a repo without any. */
export function siblingNamesOf(access: SandboxAccess, repo: string): string[] {
  return access.repoSetups?.[repo.toLowerCase()]?.siblings ?? [];
}

/** The same siblings by folder name, as the sandbox and the repo tools name them. */
export function siblingFolders(access: SandboxAccess, repo: string): string[] {
  return siblingNamesOf(access, repo).map(repoFolderName);
}

/** What sandbox_restore restores when the agent names no target: the repo's configured restore target and each area's, else the repo's root (empty). */
export function restoreTargetsOf(access: SandboxAccess, repo: string): string[] {
  const setup = access.repoSetups?.[repo.toLowerCase()];
  const targets = [setup?.restore, ...(setup?.areas ?? []).map((area) => area.restore)].filter((target): target is string => typeof target === "string" && target.length > 0);

  return targets.length > 0 ? [...new Set(targets)] : [""];
}
