import type { ActionApprovalMark, AnswerForm, HumanTaskStep, RunModel, WorkerApprovalMark, Evidence } from "@powerloom/core";
import type { HandoffDraft } from "./HandoffDraft";
import type { PartialResultMark } from "./PartialResultMark";
import type { TaskEffort } from "./TaskEffort";

// A task or question an agent created with task_create or hand_off; written only when its run succeeds.
export interface CreatedTask {
  /** A task type from the creator's canAssign (research, planning, implement, docs), or "user" (hand_off to a person). */
  assignee: string;
  kind: "task" | "question";
  title: string;
  /** The problem or question, with its facts; not the creator's guess at the answer. */
  goal: string;
  doneWhen: string;
  outOfScope: string | null;
  effort: TaskEffort;
  reason: string;
  evidence: Evidence[];
  blocking: boolean;
  /** Item ids, or `new:<n>` for the n-th task created earlier in the same run. */
  dependsOn: string[];
  options: string[];
  /** A question's recommended option: one of `options`; null for none. */
  recommended?: string | null;
  /** A question only the user may answer: neither an Auto run nor a flow's Coordinator does. */
  userDecides?: boolean;
  steps: HumanTaskStep[];
  /** The preset controls a person answers with, instead of free text; null for none. */
  form: AnswerForm | null;
  docPath: string | null;
  /** What hand_off asks of the item; null for task_create's plain tasks. */
  handoff: HandoffDraft | null;
  /** Set only by the code that asks the user to approve a flow's worker, never from an agent's input. */
  workerApproval?: WorkerApprovalMark;
  /** Set only by the code that asks the user to approve a user action's call, never from an agent's input. */
  actionApproval?: ActionApprovalMark;
  /** Set only by the code that asks the user about a partial result, never from an agent's input. */
  partialResult?: PartialResultMark;
  /** The model its creator chose for the child (`data.runModel`); left out or null: the child takes the creating task's, if it has one. */
  runModel?: RunModel | null;
}
