import type { Crumb } from "./Crumb";
import type { TaskHrefs } from "./TaskHrefs";

// Where the PBI page links to: each app routes to its own pages. The PBI's own address, its tasks, runs, executions and
// results are the task links'.
export interface PbiPageHrefs {
  task: TaskHrefs;
  /** A file attached to the PBI, as a download. */
  attachment: (adoId: number, attachmentId: number) => string;
  /** Where the page sits, up to the PBI itself (the last crumb has no link); `parent` is the PBI above it, when there is one. */
  crumbs: (adoId: number, parent: { adoId: number } | null) => Crumb[];
}
