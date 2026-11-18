import { buildCommandsOf, readRepoCommandSettings, repoSetupOf, type RepoCheck } from "@powerloom/core";
import type { BuildCommands, PowerLoomDb } from "@powerloom/db";
import type { RepoSetup } from "@powerloom/core";

/** The checks a review runs for a repo: the ones its settings list, else its build command (a repo that already builds needs no setup, and the build prints the compiler's warnings), else none. */
export function checksWithFallback(commands: BuildCommands, setup: Pick<RepoSetup, "checks">): RepoCheck[] {
  if (setup.checks.length > 0) {
    return setup.checks;
  }

  return commands.build ? [{ name: "build", command: commands.build }] : [];
}

/** The checks of a vault's repo, by its catalogue name. */
export async function repoChecksOf(db: PowerLoomDb, vault: string, repoName: string): Promise<RepoCheck[]> {
  const settings = await readRepoCommandSettings(db, vault);

  return checksWithFallback(buildCommandsOf(settings, repoName), repoSetupOf(settings, repoName));
}
