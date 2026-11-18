import type { workItem } from "@powerloom/db";
import type { BugInfo } from "./BugInfo";
import type { ChildItem } from "./ChildItem";

type WorkItemRow = typeof workItem.$inferSelect;

// A PBI as `pbi.get` returns it: its fields, the work branch (pbi.saveBranch) and every field `pbi.update` sets (work branch: null until its first planning or implementation
// run; branch type: null for the default, bugfix for a Bug and feature otherwise), parent, child items, bug record, repos and skills.
export type PbiOverview = Pick<WorkItemRow, "adoId" | "title" | "type" | "source" | "vault" | "adoState" | "pipelineStatus" | "descriptionMd" | "acceptanceCriteriaMd" | "workBranch" | "branchType"> & {
  adoUrl: string | null;
  notePath: string | null; // relative to the vault's backlog folder in PowerLoom's backlog vault
  parent: { adoId: number; title: string } | null;
  children: ChildItem[];
  bug: BugInfo | null;
  repos: string[];
  skills: string[];
};
