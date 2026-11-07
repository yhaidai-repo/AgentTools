import type { PowerLoomDb, localItem } from "@powerloom/db";
import type { RepoSource } from "../models/RepoSource";
import { agentRepos, pbiRepoSources, type CatalogRepoRef } from "../repos/agentRepos";
import type { WorkTarget } from "./models/WorkTarget";

type ItemRow = typeof localItem.$inferSelect;

// The repo the work is planned and built in. A PBI's: its first enabled repo. A task's: the first of its `data.repos` in
// the vault's catalogue (the task's own, else its root's); null when none is there, so the run blocks naming the fix.
export async function workRepo(db: PowerLoomDb, target: WorkTarget, task: ItemRow): Promise<CatalogRepoRef | null> {
  const sources = target.kind === "pbi" ? await pbiRepoSources(db, target.pbi.adoId) : [taskRepoSource(target.root, task)];
  const repos = await agentRepos(db, sources);

  return target.kind === "pbi" ? repos[0] ?? null : firstNamed(repos, sources[0].names);
}

export function taskRepoSource(root: ItemRow, task: ItemRow): RepoSource {
  const own = repoNamesOf(task);

  return own.length > 0 ? { vault: task.vault, names: own } : { vault: root.vault, names: repoNamesOf(root) };
}

export function repoNamesOf(task: ItemRow): string[] {
  const repos = (task.data as { repos?: unknown } | null)?.repos;

  return Array.isArray(repos) ? repos.filter((name): name is string => typeof name === "string") : [];
}

export function firstNamed(repos: CatalogRepoRef[], names: string[]): CatalogRepoRef | null {
  const named = names.flatMap((name) => repos.filter((repo) => repo.catalogName?.toLowerCase() === name.toLowerCase()));

  return named[0] ?? null;
}
