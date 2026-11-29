import { statSync } from "node:fs";
import { join, posix } from "node:path";
import { PROJECT_FILE } from "@powerloom/sandbox";
import type { RestoreRepos } from "./models/RestoreRepos";

// A drive letter or a leading separator.
const ABSOLUTE = /^([A-Za-z]:|[\\/])/;

/**
 * A new project's ProjectReference as its stand-in may carry it: the canonical path, from the project's folder, to a
 * project of the repo or of a sibling the restore gets, which is in the unchanged cache or among the new projects. Null
 * otherwise: the restore container also holds the packages it downloads, whose project files must never be evaluated.
 */
export function containedReference(include: string, project: string, repos: RestoreRepos, newPaths: ReadonlySet<string>): string | null {
  if (ABSOLUTE.test(include)) {
    return null;
  }

  // As the restore's workspace has them: a folder per repo, side by side.
  const folder = posix.dirname(`${repos.repo}/${project}`);
  const target = posix.join(folder, include.replace(/\\/g, "/"));

  return PROJECT_FILE.test(target) && isRestoredProject(target, repos, newPaths) ? posix.relative(folder, target) : null;
}

function isRestoredProject(target: string, repos: RestoreRepos, newPaths: ReadonlySet<string>): boolean {
  const [repo, ...rest] = target.split("/");

  if (repo !== repos.repo && !repos.siblings.includes(repo)) {
    return false;
  }

  const isNew = repo === repos.repo && newPaths.has(rest.join("/"));

  return isNew || isFile(join(repos.cacheRoot, target));
}

function isFile(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}
