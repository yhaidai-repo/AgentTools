import { z } from "zod";
import type { Command } from "../models/Command";
import type { RepoBuildCommands } from "../models/RepoBuildCommands";
import type { RepoSetup } from "../models/RepoSetup";
import { repoChecksInput } from "../repoChecks";
import { repoCommandInput, saveRepoCommands } from "../repoCommands";
import { repoSetupOf } from "../repoSetup";
import { areaOf, repoAreaInput, restoreTargetInput } from "../repoSetupInput";
import { readRepoCommandSettings } from "../settings";
import type { PowerLoomDb } from "@powerloom/db";
import { catalogRepoNamed, catalogRepos } from "../repos";
import { vaultInput } from "./inputs";

type SaveInput = { vault: string; repo: string; build: string; test: string; restore?: string; siblings?: string[]; areas?: z.infer<typeof repoAreaInput>[]; checks?: z.infer<typeof repoChecksInput> };

// Settings → Repositories: what the implementation agent's GSD builds and tests with (workflow.build_command and
// test_command), run in the run's sandbox when the worktree's shell is given one of them. Also what its sandbox needs to restore and build the repo (KI-020).
export const saveRepoCommandsCommand: Command<SaveInput, RepoBuildCommands> = {
  name: "repo.saveCommands",
  description: "Set a repo's build and test commands for the vault's coding runs (Settings → Repositories): the implementation agent builds and tests with them, in the run's sandbox. Each is one command or `cd <folder> && <command>`; an empty one clears it. Optional, for a repo whose solutions need more than its root: `restore` (the solution or project, relative to the repo's root, that sandbox_restore restores; empty clears), `siblings` (catalogue repos its solutions reference next to it, e.g. PVS.Shared for `../PVS.Shared/x.csproj`; they are copied into the sandbox beside the repo, so the repo's worktree is copied, not mounted; an empty list clears) and `areas` (each area with its own solution: name, folder, restore, build, test; the list replaces the earlier one, an empty list clears), e.g. Signals with folder `Signals`, restore `Signals/PVS.Signals.sln`, build `cd Signals && dotnet build PVS.Signals.sln`. Also optional, `checks`: the commands a review runs in its sandbox to read compiler and analyzer warnings, each {name, command} (one command or `cd <folder> && <command>`; `{files}` stands for the review's changed files), e.g. a build that prints warnings, `dotnet format --verify-no-changes --include {files}`, `tsc --noEmit`; the list replaces the earlier one, an empty list clears it. Parts you leave out stay as they are. Ask the user for the repo and for each command they didn't give (settings_get lists the catalogue with the current commands); show what you will save and save after their yes.",
  input: z.object({
    vault: vaultInput,
    repo: z.string().trim().min(1).describe("The repo's name, as settings_get lists it (any case)"),
    build: repoCommandInput.describe("The build command; empty clears it"),
    test: repoCommandInput.describe("The test command; empty clears it"),
    restore: restoreTargetInput.optional().describe("The solution or project sandbox_restore restores for the repo's root, e.g. src/App.sln; empty clears it"),
    siblings: z.array(z.string().trim().min(1)).max(10).optional().describe("Catalogue repos copied into the sandbox next to this one, e.g. PVS.Shared"),
    areas: z.array(repoAreaInput).max(20).optional().describe("Areas of the repo with a solution of their own"),
    checks: repoChecksInput.optional().describe("The review check commands; left out keeps the saved ones, [] clears them"),
  }),
  async run(context, input) {
    const repo = await catalogRepoNamed(context.db, input.vault, input.repo);

    if (!repo) {
      return { ok: false, error: `No repo ${input.repo} in the catalogue of ${input.vault} (settings_get lists it).` };
    }

    const siblings = await siblingNames(context.db, input.vault, repo.name, input.siblings);

    if (!siblings.ok) {
      return siblings;
    }

    const commands = { build: input.build || null, test: input.test || null };
    const setup: Partial<RepoSetup> = {
      ...(input.restore === undefined ? {} : { restore: input.restore || null }),
      ...(siblings.value === undefined ? {} : { siblings: siblings.value }),
      ...(input.areas === undefined ? {} : { areas: input.areas.map(areaOf) }),
      ...(input.checks === undefined ? {} : { checks: input.checks }),
    };

    await saveRepoCommands(context.db, input.vault, repo.name, commands, setup);

    return { ok: true, value: { repo: repo.name, ...commands, ...repoSetupOf(await readRepoCommandSettings(context.db, input.vault), repo.name) } };
  },
};

type Siblings = { ok: true; value: string[] | undefined } | { ok: false; error: string };

// The siblings as the catalogue names them: each an enabled repo of the vault other than the repo itself; undefined when the input leaves them out.
async function siblingNames(db: PowerLoomDb, vault: string, repoName: string, given: string[] | undefined): Promise<Siblings> {
  if (given === undefined) {
    return { ok: true, value: undefined };
  }

  const rows = await catalogRepos(db, vault, given);
  const found = new Set(rows.map((row) => row.name.toLowerCase()));
  const missing = given.filter((name) => !found.has(name.toLowerCase()));

  if (missing.length > 0) {
    return { ok: false, error: `No enabled repo ${missing.join(", ")} in the catalogue of ${vault} (settings_get lists it).` };
  }

  const names = rows.map((row) => row.name);

  return names.includes(repoName) ? { ok: false, error: `${repoName} cannot be its own sibling.` } : { ok: true, value: names };
}
