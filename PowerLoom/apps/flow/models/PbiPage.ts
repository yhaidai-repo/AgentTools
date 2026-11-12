import type { ChildItem, NestedChildItem, PipelineStatus } from "@powerloom/core";
import type { AttachmentEntry, ItemListRow } from "@powerloom/ui";
import type { PbiExecution } from "./PbiExecution";

// Everything Flow's PBI page shows: the PBI's own fields, the work items below it at any depth (its bugs apart), its files,
// its tasks and the executions that ran for it.
export interface PbiPage {
  pbi: {
    adoId: number;
    title: string;
    type: string;
    pipelineStatus: PipelineStatus;
    priority: number | null;
    assignedTo: string | null;
    descriptionMd: string | null;
    acceptanceCriteriaMd: string | null;
    /** The bug record's source when the PBI is a reported bug. */
    bugSource: ChildItem["bugSource"];
    changedAt: Date;
  };
  parent: { adoId: number; title: string } | null;
  children: NestedChildItem[];
  bugs: NestedChildItem[];
  attachments: AttachmentEntry[];
  tasks: ItemListRow[];
  executions: PbiExecution[];
}
