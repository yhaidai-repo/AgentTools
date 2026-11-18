import { allCommandsOf, readRepoCommandSettings, repoSetupOf } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { repoFolderName } from "../repos/agentRepos";
import type { RepoSetups } from "./models/RepoSetups";

/** Every build and test command the vault configured (vault setting `repoCommands`, the implementation agent's GSD
 *  build_command and test_command, and each area's), whatever the repo: a shell command equal to one of them is a build or test the
 *  run's sandbox runs. */
export async function readBuildCommands(db: PowerLoomDb, vault: string): Promise<string[]> {
  return allCommandsOf(await readRepoCommandSettings(db, vault));
}

/** What each configured repo's sandbox needs besides commands: its restore targets, sibling repos and areas, by folder name. */
export async function readRepoSetups(db: PowerLoomDb, vault: string): Promise<RepoSetups> {
  const settings = await readRepoCommandSettings(db, vault);

  return Object.fromEntries(Object.keys(settings.repos).map((name) => [repoFolderName(name).toLowerCase(), repoSetupOf(settings, name)]));
}
