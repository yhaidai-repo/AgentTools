import type { PackageAddition, RestoreResult, SandboxAnswer } from "@powerloom/sandbox";
import { z } from "zod";
import type { AgentDeps } from "../models/AgentDeps";
import type { OutsideAccessContext } from "@powerloom/core";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { defineOutsideTool } from "../outsideAccess";
import type { RunSandbox } from "./models/RunSandbox";
import type { SandboxAccess } from "./models/SandboxAccess";
import { mergedRestore } from "./mergedRestore";
import type { NewProjects } from "./models/NewProjects";
import { NO_NEW_PROJECTS, newProjects } from "./newProjects";
import { followedByFiles, isWorktreeRepo, restoreSnapshotOf, workspaceSnapshot } from "./repoSnapshot";
import { restoreTargetsOf, siblingFolders } from "./repoSetupLookup";
import { RestoreProgressReporter } from "./RestoreProgressReporter";
import { failure, noSandbox, resourceOf } from "./sandboxResults";

// `dotnet add package` names the version it chose: "PackageReference for package 'Polly' version '8.4.2' added …".
const ADDED_REFERENCE = /package '[^']+' version '[^']+'/g;

// sandbox_restore (phase 3, user decision 2026-10-29: a tool the agent calls when it needs packages). It restores from
// the repo's unchanged files, sent again from the cache, never from the agent's edited copy: the restore runs the
// repo's build files with the network and the feeds' sign-ins, so an edit must not reach it.
export function restoreTool(deps: AgentDeps, context: OutsideAccessContext, access: SandboxAccess, sandbox: RunSandbox) {
  return defineOutsideTool(deps.outside, context, {
    name: "sandbox_restore",
    annotations: { readOnly: false },
    description: "Fetch the packages a repo declares (NuGet, npm from package-lock.json, Deno) so builds and tests can run in your offline sandbox. It restores the repo's unchanged files at the run's commit, not your edits; a .NET project you added in your worktree is found on each call and restored from its Sdk, target frameworks and references only. A project that needs Windows does not fail the restore: the answer names it, and it cannot be built here. To use a NuGet package the repo doesn't reference yet, name it in `packages`: the restore adds it with `dotnet add package` and fetches it; then add the same PackageReference (with the version the answer shows) in your own copy, and the build finds it offline. Name a solution or project to restore only that; leave it out for the targets the repo's settings name (a restore solution, and each area's, e.g. Signals/PVS.Signals.sln) or, with none, the repo's root. A repo with sibling repos in its settings is restored with them beside it. Afterwards build as usual (packages are found offline under /packages; the vault's next runs find them there too); for npm run `npm ci --offline`.",
    input: {
      repo: z.string().min(1).describe("A repo copied in by sandbox_open"),
      target: z.string().optional().describe("A solution, project or folder of the repo, e.g. src/App.sln; leave out for the repo's configured targets, else its root"),
      packages: z.array(z.object({
        project: z.string().min(1).describe("The project, relative to the repo's root, e.g. src/Api/Api.csproj"),
        id: z.string().min(1).describe("The NuGet package id"),
        version: z.string().optional().describe("The version; leave out for the newest"),
      })).optional().describe("NuGet packages to add to projects and fetch, before the restore"),
    },
    resource: (input) => resourceOf(access, sandbox, `restore ${input.repo}`),
    request: (input) => `restore ${input.repo}${input.target ? `/${input.target}` : ""}`,
    handler: async (input, call) => {
      if (!sandbox.info) {
        return noSandbox();
      }

      if (!sandbox.repos.includes(input.repo)) {
        return { text: `${input.repo} is not in your sandbox: copy it in with sandbox_open first.`, isError: true };
      }

      const { id } = sandbox.info;
      const siblings = siblingFolders(access, input.repo);
      const added = await addedProjects(deps, input.repo, siblings);
      const snapshot = () => restoreSnapshot(deps.repoCache.root, input.repo, siblings, added);
      const reporter = new RestoreProgressReporter(() => access.client.restoreProgress(id, input.repo), call);
      const targets = input.target === undefined ? [...restoreTargetsOf(access, input.repo), ...added.files.map((file) => file.path)] : [input.target];
      const answer = await reporter.watch(restoreTargets(access, { id, repo: input.repo, targets, packages: input.packages ?? [], snapshot }));

      markRestored(sandbox, input.repo);
      deps.runBuildLog?.restores.push({ repo: input.repo, ok: answer.ok && answer.value.ok, at: new Date().toISOString() });

      return answer.ok ? restoreText({ ...answer.value, skipped: [...added.notes, ...answer.value.skipped] }) : failure(answer);
    },
  });
}

// One restore per target, in turn (they share the package cache): the first that cannot be asked ends the call. The tar is made again for each, from the cache's unchanged files:
// the repo's alone, or with its sibling repos beside it, the layout its solutions' references to them expect (KI-020). The packages the agent names are added in the first restore only.
async function restoreTargets(access: SandboxAccess, what: { id: string; repo: string; targets: string[]; packages: PackageAddition[]; snapshot: () => Promise<ReadableStream<Uint8Array>> }): Promise<SandboxAnswer<RestoreResult>> {
  const siblings = siblingFolders(access, what.repo);
  const results: RestoreResult[] = [];

  for (const [index, target] of what.targets.entries()) {
    const answer = await access.client.restore(what.id, what.repo, target, await what.snapshot(), access.feeds, access.packageHosts, index === 0 ? what.packages : [], siblings);

    if (!answer.ok) {
      return answer;
    }

    results.push(answer.value);
  }

  return { ok: true, value: mergedRestore(results) };
}

function addedProjects(deps: AgentDeps, repo: string, siblings: string[]): Promise<NewProjects> {
  const worktree = deps.runWorktree?.current ?? null;

  if (!worktree || !isWorktreeRepo(worktree, repo)) {
    return Promise.resolve(NO_NEW_PROJECTS);
  }

  return newProjects(worktree.path, { cacheRoot: deps.repoCache.root, repo, siblings });
}

// Beside sibling repos each repo has a folder of its own in the archive.
async function restoreSnapshot(cacheRoot: string, repo: string, siblings: string[], added: NewProjects): Promise<ReadableStream<Uint8Array>> {
  if (siblings.length === 0) {
    return followedByFiles(await restoreSnapshotOf(cacheRoot, repo), added.files);
  }

  const files = added.files.map((file) => ({ ...file, path: `${repo}/${file.path}` }));

  return followedByFiles(await workspaceSnapshot(cacheRoot, [repo, ...siblings]), files);
}

// Tried once is enough for the worktree shell's route, which otherwise restores before its first build.
function markRestored(sandbox: RunSandbox, repo: string): void {
  if (!sandbox.restored.includes(repo)) {
    sandbox.restored.push(repo);
  }
}

function restoreText(result: RestoreResult): OutsideToolResult {
  const steps = result.steps.map((step) => `- ${step.label}: ${step.exitCode === 0 ? "ok" : `failed (exit code ${step.exitCode})`} in ${(step.durationMs / 1000).toFixed(1)} s`);
  const failures = result.steps.filter((step) => step.exitCode !== 0).map((step) => `\n${step.label}:\n${step.output}`);
  const added = result.steps.filter((step) => step.exitCode === 0).flatMap((step) => [...step.output.matchAll(ADDED_REFERENCE)].map((match) => `- added ${match[0]}`));
  const skipped = result.skipped.map((note) => `- ${note}`);
  const lines = [result.ok ? `Restored into ${result.packagesPath}.` : "The restore did not fully succeed.", ...steps, ...added, ...skipped, ...failures];

  return { text: lines.join("\n"), isError: !result.ok, rows: result.steps.length };
}
