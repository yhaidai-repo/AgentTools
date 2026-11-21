import type { AnswerForm, HumanTaskStep, RunModel } from "@powerloom/core";
import type { Evidence } from "../../models/Evidence";
import type { HandoffDraft } from "./HandoffDraft";
import type { TaskEffort } from "./TaskEffort";

// A task or question an agent created with create_task or hand_off; written only when its run succeeds.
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
  /** The creator marks the recommendation safe to take without a person on an Auto flow (never taken when it names something risky). */
  safeToAssume?: boolean;
  /** False for a question the code wrote itself (its words quote the run's result): only its option is screened for risk. */
  screenText?: boolean;
  steps: HumanTaskStep[];
  /** The preset controls a person answers with, instead of free text; null for none. */
  form: AnswerForm | null;
  docPath: string | null;
  /** What hand_off asks of the item; null for create_task's plain tasks. */
  handoff: HandoffDraft | null;
  /** The model its creator chose for the child (`data.runModel`); left out or null: the child takes the creating task's, if it has one. */
  runModel?: RunModel | null;
}
