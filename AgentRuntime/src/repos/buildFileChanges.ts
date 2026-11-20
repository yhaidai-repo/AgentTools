import type { GitRunner } from "../models/GitRunner";
import { agentControlChanges } from "./agentControlChanges";

// A literal path, never a pattern.
const LITERAL = { GIT_LITERAL_PATHSPECS: "1" };
// What a host build or install runs or fetches from: project and solution files, MSBuild imports, SDK pins, tools, package manifests, lockfiles, feeds, container and compose files, scripts.
const BUILD_FILE = /(^|\/)(directory\.build\.[^/]+|nuget\.config|global\.json|dotnet-tools\.json|package\.json|package-lock\.json|packages\.lock\.json|yarn\.lock|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.npmrc|\.yarnrc[^/]*|\.pnpmfile\.cjs|makefile|dockerfile[^/]*|(docker-)?compose[^/]*\.ya?ml|[^/]*\.(csproj|vbproj|fsproj|proj|props|targets|msbuild|sln|slnx|slnf|ps1|psm1|psd1|sh|cmd|bat))$/i;
// A newline or another control character in a name: nothing a person reads can show it as it is, so such a path always needs a person.
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;

/** The paths of `base..tip` that decide what a build or an agent runs on the host: the agent control files and submodules (agentControlChanges) and every build input (BUILD_FILE:
 *  project, solution and MSBuild files, SDK pins, package manifests and lockfiles, feeds, container and compose files, scripts), and any path with a control character in its name. A changed
 *  dependency can carry an install script, so any change to a manifest counts, not only to its scripts. Empty when the branch changes none of them. */
export async function buildFileChanges(git: GitRunner, cwd: string, base: string, tip: string): Promise<string[]> {
  const control = await agentControlChanges(git, cwd, base, tip);
  const changed = await changedPaths(git, cwd, base, tip);

  return [...new Set([...control, ...changed.filter(needsApproval)])].sort();
}

function needsApproval(path: string): boolean {
  return BUILD_FILE.test(path) || CONTROL_CHARACTER.test(path);
}

// The runner's git config hides submodule changes from diffs, so they are asked for.
async function changedPaths(git: GitRunner, cwd: string, base: string, tip: string): Promise<string[]> {
  const output = await git(["diff", "--name-only", "--no-renames", "--ignore-submodules=none", "-z", base, tip], cwd, [], LITERAL);

  return output.split("\0").filter((path) => path !== "");
}
