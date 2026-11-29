import { existsSync, type Dirent } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { PROJECT_FILE } from "@powerloom/sandbox";
import { containedReference } from "./containedReference";
import type { NewProjects } from "./models/NewProjects";
import type { ProjectSource } from "./models/ProjectSource";
import type { RestoreOnlyProject } from "./models/RestoreOnlyProject";
import type { RestoreRepos } from "./models/RestoreRepos";
import { hasDotnetSdk, restoreOnlyProject } from "./restoreOnlyProject";

// A restore takes its targets by path: a name outside these is not one the restore service is asked for.
const PLAIN_PATH = /^[A-Za-z0-9_ .()+/-]+$/;
const BUILD_OUTPUT = ["node_modules", "bin", "obj", "artifacts", "TestResults", "dist", "coverage"];
// Each new project is a restore of its own, in its own container.
const MAX_NEW_PROJECTS = 20;
const MAX_PROJECT_BYTES = 256 * 1024;
const OTHER_SDK = "its Sdk is not one of Microsoft.NET.Sdk, .Web, .Worker, .Razor or .BlazorWebAssembly";

export const NO_NEW_PROJECTS: NewProjects = { files: [], notes: [] };

/**
 * The project files in the run's worktree that the repo's unchanged copy doesn't have, read at each call, so a project
 * the run added since the last restore is found. Each comes as a stand-in (restoreOnlyProject), never as the agent wrote it.
 */
export async function newProjects(worktree: string, repos: RestoreRepos): Promise<NewProjects> {
  const unchanged = join(repos.cacheRoot, repos.repo);
  const found = existsSync(worktree) ? await projectPaths(worktree, "") : [];
  const added = found.filter((path) => !existsSync(join(unchanged, path))).sort();

  if (added.length === 0) {
    return NO_NEW_PROJECTS;
  }

  // The repo's own restore commands replace the detected steps for any target, so they can't be pointed at one project.
  if (existsSync(join(unchanged, ".powerloom", "sandbox.json"))) {
    return { files: [], notes: [`not restored: ${added.join(", ")} (new in your worktree; this repo restores with its own .powerloom/sandbox.json commands)`] };
  }

  return standIns(worktree, repos, added);
}

// Dot folders hold tools' own files; links are neither files nor folders here, so they are not followed.
async function projectPaths(root: string, folder: string): Promise<string[]> {
  const entries = await readdir(join(root, folder), { withFileTypes: true });
  const found = await Promise.all(entries.map((entry) => projectsAt(root, folder === "" ? entry.name : `${folder}/${entry.name}`, entry)));

  return found.flat();
}

async function projectsAt(root: string, path: string, entry: Dirent): Promise<string[]> {
  if (entry.isDirectory()) {
    return isSkippedFolder(entry.name) ? [] : projectPaths(root, path);
  }

  return entry.isFile() && PROJECT_FILE.test(entry.name) ? [path] : [];
}

function isSkippedFolder(name: string): boolean {
  return name.startsWith(".") || BUILD_OUTPUT.includes(name);
}

// All are read first: one new project may reference another, which only counts when that one is restored too.
async function standIns(worktree: string, repos: RestoreRepos, added: string[]): Promise<NewProjects> {
  const sources = await Promise.all(added.slice(0, MAX_NEW_PROJECTS).map((path) => sourceOf(worktree, path)));
  const restored = new Set(sources.flatMap((source) => ("text" in source ? [source.path] : [])));
  const results = sources.map((source) => standIn(source, repos, restored));
  const beyond = added.slice(MAX_NEW_PROJECTS);
  const capped = beyond.length > 0 ? [`not restored: ${beyond.join(", ")} (at most ${MAX_NEW_PROJECTS} new projects a restore)`] : [];

  return {
    files: results.flatMap((result) => result.files),
    notes: [...results.flatMap((result) => result.notes), ...capped],
  };
}

async function sourceOf(worktree: string, path: string): Promise<ProjectSource> {
  if (!PLAIN_PATH.test(path) || path.startsWith("-")) {
    return { path, refusal: "its path has characters a restore target can't have" };
  }

  const file = join(worktree, path);

  if ((await stat(file)).size > MAX_PROJECT_BYTES) {
    return { path, refusal: `it is over ${MAX_PROJECT_BYTES} bytes` };
  }

  const text = await readFile(file, "utf8");

  return hasDotnetSdk(text) ? { path, text } : { path, refusal: OTHER_SDK };
}

function standIn(source: ProjectSource, repos: RestoreRepos, restored: ReadonlySet<string>): NewProjects {
  if ("refusal" in source) {
    return notRestored(source.path, source.refusal);
  }

  const project = restoreOnlyProject(source.text, (include) => containedReference(include, source.path, repos, restored));

  if (project === null) {
    return notRestored(source.path, OTHER_SDK);
  }

  return { files: [{ path: source.path, text: project.text }], notes: [restoredNote(source.path, project)] };
}

function restoredNote(path: string, project: RestoreOnlyProject): string {
  const packages = project.droppedPackages > 0 ? `; ${project.droppedPackages} package reference(s) with values a restore can't take were left out` : "";
  const references = project.refusedReferences.map((include) => `; refused ProjectReference "${include}": not a project of this repo or its sibling repos that the restore has`);

  return `${path} is new in your worktree: restored from its Sdk, target frameworks and references only${packages}${references.join("")}`;
}

function notRestored(path: string, reason: string): NewProjects {
  return { files: [], notes: [`not restored: ${path} (new in your worktree; ${reason})`] };
}
