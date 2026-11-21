import { buildCommandsOf, readRepoCommandSettings } from "@powerloom/core";
import type { BuildCommands, PowerLoomDb, localItem } from "@powerloom/db";
import { workWorkspace } from "../planning/planningWorkspace";
import type { CatalogRepoRef } from "../repos/agentRepos";
import type { WorkSubject } from "../work/models/WorkSubject";
import type { WorkTarget } from "../work/models/WorkTarget";
import { workRepo } from "../work/workRepo";
import { workSubject, workVault } from "../work/workTarget";
import { implementationModels, implementationSeed } from "./implementationSeed";
import { loadReviewOutcome } from "./loadReviewOutcome";
import type { PreparedImplementation } from "./models/PreparedImplementation";
import type { ReviewOutcome } from "./models/ReviewOutcome";

type ItemRow = typeof localItem.$inferSelect;

const NO_COMMANDS: BuildCommands = { build: null, test: null };

// What an implementation run works from: the review outcome first; only an approved plan gets the work branch's worktree
// (the one planning used), seeded with the run's models and the repo's build and test commands.
export async function prepareImplementation(db: PowerLoomDb, task: ItemRow, target: WorkTarget, provider: string): Promise<PreparedImplementation> {
  const subject = workSubject(target);
  const outcome = await loadReviewOutcome(db, task, target);

  if (outcome.kind !== "approved") {
    return { subject, outcome, workspace: null, commands: NO_COMMANDS };
  }

  const repo = await workRepo(db, target, task);

  if (!repo) {
    return { subject, outcome: noRepo(subject), workspace: null, commands: NO_COMMANDS };
  }

  const commands = repoCommands(await readRepoCommandSettings(db, workVault(target)), repo);

  return { subject, outcome, workspace: workWorkspace(repo, target, implementationSeed(implementationModels(task.data, provider), commands, provider)), commands };
}

// The repo's commands by its catalogue name (the name agents give may differ in case).
export function repoCommands(settings: { repos: Record<string, Partial<BuildCommands>> }, repo: Pick<CatalogRepoRef, "name" | "catalogName">): BuildCommands {
  return buildCommandsOf(settings, repo.catalogName ?? repo.name);
}

function noRepo(subject: WorkSubject): ReviewOutcome {
  const fix = subject === "PBI" ? "confirm its repo" : "name an enabled repo in its repos";

  return { kind: "blocked", reason: `The ${subject} has no enabled repo to build in: ${fix}, then Re-run.` };
}
