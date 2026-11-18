import type { RepoCommandSettings } from "./models/RepoCommandSettings";
import type { RepoSetup } from "./models/RepoSetup";

const NO_SETUP: RepoSetup = { restore: null, siblings: [], areas: [], checks: [] };

/** A repo's sandbox setup by its catalogue name, matched case-insensitively like its commands. */
export function repoSetupOf(settings: RepoCommandSettings, repoName: string): RepoSetup {
  const wanted = repoName.toLowerCase();
  const entry = Object.entries(settings.repos).find(([name]) => name.toLowerCase() === wanted)?.[1];

  if (!entry) {
    return NO_SETUP;
  }

  return { restore: entry.restore || null, siblings: entry.siblings ?? [], areas: entry.areas ?? [], checks: entry.checks ?? [] };
}

/** Every build and test command of a repo's entry: its own and each area's. */
export function allCommandsOf(settings: RepoCommandSettings): string[] {
  const entries = Object.values(settings.repos);
  const commands = entries.flatMap((entry) => [entry.build, entry.test, ...(entry.areas ?? []).flatMap((area) => [area.build, area.test])]);

  return commands.filter((command): command is string => typeof command === "string" && command.trim().length > 0);
}
