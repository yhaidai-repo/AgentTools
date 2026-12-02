import { agentFilesOnBranch, git } from "@agenttools/runtime";
import type { BuildCommit } from "@powerloom/db";
import { WorktreePlanningFolder } from "../planning/WorktreePlanningFolder";
import type { PlanningFolder } from "../planning/models/PlanningFolder";
import type { PlanningInspector } from "../planning/PlanningInspector";
import type { BuildSource } from "./models/BuildSource";
import type { RunGit } from "./models/RunGit";

const GIT_TIMEOUT_MS = 60_000;
const FIELD = "\u001f";
const COMMIT_FORMAT = "--format=%H%x1f%s";

// The run's worktree as write_implementation reads it: GSD's .planning/ folder and the branch's local commits. Only local
// refs are read; nothing is fetched. `runGit`: where the branch's history is read when the run commits in a git dir of its own; the remote's `base` is
// still resolved by the runner's git, the one that holds origin.
export class WorktreeBuildSource implements BuildSource {
  readonly planning: PlanningFolder;

  constructor(private readonly worktree: string, inspector: PlanningInspector, private readonly runGit: RunGit | null = null) {
    this.planning = new WorktreePlanningFolder(worktree, inspector);
  }

  async commits(base: string): Promise<BuildCommit[]> {
    const log = await this.readHistory(["log", "--reverse", COMMIT_FORMAT, `${await this.baseRef(base)}..HEAD`]);

    return log.split(/\r?\n/).filter(Boolean).map(commitOf);
  }

  async agentFilesAdded(base: string): Promise<string[]> {
    return agentFilesOnBranch(this.worktree, await this.baseRef(base), this.runGit ?? undefined);
  }

  async filesChanged(base: string): Promise<string[]> {
    const names = await this.readHistory(["-c", "core.quotepath=off", "log", "--format=", "--name-only", `${await this.baseRef(base)}..HEAD`]);

    return [...new Set(names.split(/\r?\n/).filter(Boolean))];
  }

  async head(): Promise<string | null> {
    return (await this.readHistory(["rev-parse", "HEAD"])).trim() || null;
  }

  // A run's own git dir holds its commits, and only its sandbox's git reads it: the runner's git sees the branch at the tip the run started at.
  private readHistory(args: string[]): Promise<string> {
    return this.runGit ? this.runGit(args) : this.git(args);
  }

  // The sandbox's git has no origin: the base is named by the commit the runner's git resolves it to.
  private async baseRef(base: string): Promise<string> {
    const ref = `origin/${base}`;

    return this.runGit ? this.commitOf(ref) : ref;
  }

  private async commitOf(ref: string): Promise<string> {
    return (await this.git(["rev-parse", "--verify", `${ref}^{commit}`])).trim();
  }

  private git(args: string[]): Promise<string> {
    return git(args, this.worktree, [], GIT_TIMEOUT_MS);
  }
}

function commitOf(line: string): BuildCommit {
  const [sha, message] = line.split(FIELD);

  return { sha, message: message ?? "" };
}
