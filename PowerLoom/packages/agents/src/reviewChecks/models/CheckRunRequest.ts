import type { RepoCheck } from "@powerloom/core";
import type { CheckHost } from "./CheckHost";
import type { CheckLimits } from "./CheckLimits";

export interface CheckRunRequest {
  host: CheckHost;
  checks: RepoCheck[];
  /** The review's changed files that exist in the head tree (repo-relative, forward slashes): what `{files}` stands for. */
  headFiles: string[];
  /** The same files as the base tree has them: a file the change adds is not there, so a check run on the base is not given it. */
  baseFiles: string[];
  /** Files the change renamed, old path to new: a warning the base printed for the old path is the head's warning for the new one. */
  renamed: Record<string, string>;
  limits: CheckLimits;
  /** The clock, for the total time; tests set it. */
  now?: () => number;
}
