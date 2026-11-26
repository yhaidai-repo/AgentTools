// Why the work branch can't be opened for a run yet: a hot-fix whose base a person has to say (`base-question`, PowerLoom asks it and the
// task waits), or a PBI whose active pull request in the repo comes from another branch (`pull-request`, the run pauses until a person sets
// the work branch).
export interface WorkHold {
  kind: "base-question" | "pull-request";
  reason: string;
}
