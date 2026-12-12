import type { FlowExecutionStatus, FlowTargetKind } from "@powerloom/db";
import type { ExecutionAttention } from "./ExecutionAttention";
import type { FlowDefinition } from "./FlowDefinition";
import type { FlowExecutionStep } from "./FlowExecutionStep";
import type { FlowLoopRounds } from "./FlowLoopRounds";
import type { FlowStartedBy } from "./FlowStartedBy";
import type { PersonItem } from "./PersonItem";
import type { RetiredFollowUp } from "./RetiredFollowUp";

// One run of a flow for a PBI or a task, with the definition snapshot it started from and, per agent node, the task the
// engine (or an upstream agent) created for it (phase 2).
export interface FlowExecution {
  id: string;
  flowId: string;
  flowVersion: number;
  vault: string;
  targetKind: FlowTargetKind;
  /** The PBI it runs for: its own, else its target task's (core's executionPbiId). */
  pbiId: number | null;
  /** That PBI's title; null without a PBI or when the PBI is not in PowerLoom. */
  pbiTitle: string | null;
  itemId: string | null;
  /** The target task's title; null without a target task or when it is gone. */
  targetTitle: string | null;
  status: FlowExecutionStatus;
  error: string | null;
  startedAt: Date;
  finishedAt: Date | null;
  definition: FlowDefinition;
  steps: FlowExecutionStep[];
  /** Per loop of the definition: the round reached, the maximum and why it ended. Empty for a flow without loops. */
  loops: FlowLoopRounds[];
  /** What a start over could not do after it committed (a runner that did not stop a running step); empty otherwise. */
  warnings: string[];
  /** The execution this one started over (a start over carries no sync event of its own); null otherwise. */
  startedOverFrom: string | null;
  /** The execution that started this one over (the first, if several did); null while none did. */
  startedOverAs: string | null;
  /** The sync event that started it; null for a run started by hand. */
  startedBy: FlowStartedBy | null;
  /** What its open tasks say about it (core's attentionOf): its display state while the stored status is running. */
  attention: ExecutionAttention;
  /** The open fact proposals of the execution: they need the person's answer but never hold it (core's isFactProposal). */
  factsToConfirm: PersonItem[];
  /** The agents' own follow-up tasks this execution cancelled because its steps do their work; read for one execution's page only, empty in a list. */
  retiredFollowUps: RetiredFollowUp[];
}
