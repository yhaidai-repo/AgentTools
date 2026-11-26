/** A person's checkout as the runner reads it (read-only, under the repos mount): its files and the excludes file of its repo. */
export interface PcWorkTree {
  workTree: string;
  excludesFile: string;
  /** The person's line-ending setting (core.autocrlf), so their checked-out files read as git would read them on their PC; null when none is set. */
  autocrlf: string | null;
}
