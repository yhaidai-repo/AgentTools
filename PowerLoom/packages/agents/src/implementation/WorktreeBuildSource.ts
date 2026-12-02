import { agentFilesOnBranch, git } from "@agenttools/runtime";
import type { BuildCommit } from "@powerloom/db";
import { WorktreePlanningFolder } from "../planning/WorktreePlanningFolder";
import type { PlanningFolder } from "../planning/models/PlanningFolder";
import type { PlanningInspector } from "../planning/PlanningInspector";
import type { BuildSource } from "./models/BuildSource";

const GIT_TIMEOUT_MS = 60_000;
const FIELD = "\u001f";

// The run's worktree as write_implementation reads it: GSD's .planning/ folder and the branch's local commits. Only local
// refs are read; nothing is fetched.
export class WorktreeBuildSource implements BuildSource {
  readonly planning: PlanningFolder;

  constructor(private readonly worktree: string, inspector: PlanningInspector) {
    this.planning = new WorktreePlanningFolder(worktree, inspector);
  }

  async commits(base: string): Promise<BuildCommit[]> {
    const log = await this.git(["log", "--reverse", `--format=%H${FIELD}%s`, `origin/${base}..HEAD`]);

    return log.split(/\r?\n/).filter(Boolean).map(commitOf);
  }

  agentFilesAdded(base: string): Promise<string[]> {
    return agentFilesOnBranch(this.worktree, `origin/${base}`);
  }

  async filesChanged(base: string): Promise<string[]> {
    const names = await this.git(["-c", "core.quotepath=off", "log", "--format=", "--name-only", `origin/${base}..HEAD`]);

    return [...new Set(names.split(/\r?\n/).filter(Boolean))];
  }

  async head(): Promise<string | null> {
    return (await this.git(["rev-parse", "HEAD"])).trim() || null;
  }

  private git(args: string[]): Promise<string> {
    return git(args, this.worktree, [], GIT_TIMEOUT_MS);
  }
}

function commitOf(line: string): BuildCommit {
  const [sha, message] = line.split(FIELD);

  return { sha, message: message ?? "" };
}
