import type { AgentDefinition } from "@agenttools/config";
import { buildCommandsOf, latestPlanOf, readRepoCommandSettings } from "@powerloom/core";
import type { BuildCommands, PowerLoomDb, localItem } from "@powerloom/db";
import { loadRunCodeRules, plannedFilesOf } from "../codeRules/runCodeRules";
import { handedOffTasks } from "../generic/requiredHandoffs";
import type { AgentDeps } from "../models/AgentDeps";
import { workWorkspace } from "../planning/planningWorkspace";
import { workBaseBranch } from "../work/repoBaseBranch";
import type { CatalogRepoRef } from "../repos/agentRepos";
import type { WorkHold } from "../work/models/WorkHold";
import type { WorkSubject } from "../work/models/WorkSubject";
import type { WorkTarget } from "../work/models/WorkTarget";
import { workOwnerOf } from "../work/loadWorkTarget";
import { workRepo } from "../work/workRepo";
import { workHold, workSubject, workVault } from "../work/workTarget";
import { handOverOf } from "./handOverRules";
import { hasBranchReviewer } from "./hasBranchReviewer";
import { implementationModels, implementationSeed } from "./implementationSeed";
import { loadReviewOutcome } from "./loadReviewOutcome";
import type { HandOver } from "./models/HandOver";
import type { PreparedImplementation } from "./models/PreparedImplementation";
import type { ReviewOutcome } from "./models/ReviewOutcome";

type ItemRow = typeof localItem.$inferSelect;

const NO_COMMANDS: BuildCommands = { build: null, test: null };

// What an implementation run works from: the review outcome first; only an approved plan gets the work branch's worktree
// (the one planning used), seeded with the run's models, the repo's build and test commands and its code rules. A hot-fix whose base nobody said
// gets none (built on the repo's base it would carry commits the release lacks), nor a PBI whose pull request is on another branch.
export async function prepareImplementation(deps: Pick<AgentDeps, "db" | "docsRoot" | "docsVault" | "repoCache" | "config">, task: ItemRow, target: WorkTarget, agent: Pick<AgentDefinition, "model" | "canAssign" | "capabilities">): Promise<PreparedImplementation> {
  const { db } = deps;
  const subject = workSubject(target);
  const handOver = await loadHandOver(deps, task, agent.canAssign);
  const outcome = await loadReviewOutcome(db, task, target);

  if (outcome.kind !== "approved") {
    return { subject, handOver, outcome, workspace: null, commands: NO_COMMANDS, hold: null };
  }

  const repo = await workRepo(db, target, task);

  if (!repo) {
    return { subject, handOver, outcome: noRepo(subject), workspace: null, commands: NO_COMMANDS, hold: null };
  }

  const hold = workHold(target, repo.catalogName ?? repo.name);

  if (hold) {
    return { subject, handOver, outcome: heldOutcome(hold), workspace: null, commands: NO_COMMANDS, hold };
  }

  const { provider } = agent.model;
  const commands = repoCommands(await readRepoCommandSettings(db, workVault(target)), repo);

  const latestPlan = await latestPlanOf(db, await workOwnerOf(db, task));
  const codeRules = await loadRunCodeRules(deps, agent, repo, plannedFilesOf(latestPlan));
  const seed = implementationSeed(implementationModels(task.data, provider), commands, provider, codeRules);

  return { subject, handOver, outcome, workspace: workWorkspace(repo, target, seed, await workBaseBranch(deps, target, repo)), commands, hold: null, rulesProblem: codeRules.problem, mode: latestPlan?.plan.mode ?? null, plans: latestPlan?.plan.plans ?? [] };
}

async function loadHandOver(deps: Pick<AgentDeps, "db" | "config">, task: ItemRow, canAssign: readonly string[]): Promise<HandOver> {
  const facts = { canAssign, hasBranchReviewer: await hasBranchReviewer(deps.config), handedOn: await handedOffTasks(deps.db, task.id) };

  return handOverOf(task, facts);
}

// The repo's commands by its catalogue name (the name agents give may differ in case).
export function repoCommands(settings: { repos: Record<string, Partial<BuildCommands>> }, repo: Pick<CatalogRepoRef, "name" | "catalogName">): BuildCommands {
  return buildCommandsOf(settings, repo.catalogName ?? repo.name);
}

function noRepo(subject: WorkSubject): ReviewOutcome {
  const fix = subject === "PBI" ? "confirm its repo" : "name an enabled repo in its repos";

  return { kind: "blocked", reason: `The ${subject} has no enabled repo to build in: ${fix}, then Continue.` };
}

function heldOutcome(hold: WorkHold): ReviewOutcome {
  if (hold.kind === "pull-request") {
    return { kind: "blocked", reason: hold.reason };
  }

  return { kind: "blocked", reason: `The work branch has no base: ${hold.reason} PowerLoom asks a person for it, and the task waits for the answer.` };
}
