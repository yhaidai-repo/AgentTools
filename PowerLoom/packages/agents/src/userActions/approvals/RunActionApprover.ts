import { randomUUID } from "node:crypto";
import { flowMarkersOf, type ActionApprovalMark, type UserAction } from "@powerloom/core";
import type { ItemRow } from "../../models/ItemRow";
import type { TaskContext } from "../../models/TaskContext";
import { commitCreatedTasks } from "../../taskCreation/commitCreatedTasks";
import type { ActionApprovalRecord } from "../models/ActionApprovalRecord";
import type { ApprovalCall } from "../models/ApprovalCall";
import { runActorOf } from "../runActorOf";
import { actionApprovalTask } from "./actionApprovalTask";
import { actionApprovalsBlock } from "./actionApprovalsBlock";
import { QuestionApprover } from "./QuestionApprover";
import { readActionApprovals } from "./readActionApprovals";
import { readOpenApprovalIds } from "./readOpenApprovalIds";

/** How an agent run asks its person: a question on the run's task, which the task waits for. A rejection stands for the task. */
export class RunActionApprover extends QuestionApprover {
  private readonly open = new Set<string>();

  constructor(private readonly context: TaskContext, private readonly task: ItemRow, private readonly runId: number) {
    super(context.deps.db, context.deps.powerloomUrl, { actor: runActorOf(context.agent.id), vault: task.vault, taskId: task.id });
  }

  /** The approval questions the run's task must wait for. */
  waits(): string[] {
    return [...this.open];
  }

  /** Waits for the task's questions earlier runs left open: the run can't settle done over one of them. */
  async holdOpenQuestions(): Promise<void> {
    const ids = await readOpenApprovalIds(this.db, this.task.vault, this.task.id);

    ids.forEach((id) => this.holdFor(id));
  }

  /** The first message's block of what a person decided about the calls this task asked for, to these builds of the
   *  actions; empty without any. */
  async decidedBlock(actions: UserAction[]): Promise<string> {
    return actionApprovalsBlock(await readActionApprovals(this.db, this.requester), actions);
  }

  // Written at once, in a step of its own, so it stands even when the run is stopped before its commit.
  protected async writeQuestion(call: ApprovalCall, mark: ActionApprovalMark): Promise<string | null> {
    const { task, runId } = this;
    const { agent } = this.context;
    const commitContext = { pbiId: task.pbiId, vault: task.vault, parentTaskId: task.id, agent: agent.id, runId, depth: 0, docsVault: task.vault, flow: flowMarkersOf(task) };
    const step = { rootRunId: runId, stepKey: `action-approval:${randomUUID()}` };
    const [id] = await commitCreatedTasks(this.db, this.powerloomUrl, step, commitContext, [actionApprovalTask(agent.label, call, mark)]);

    return id ?? null;
  }

  protected waitingMessage({ action }: ApprovalCall, questionId: string): string {
    return `${action.name} didn't run yet: it needs a person's yes. PowerLoom asks in ${questionId} (Approve or Reject) and your task waits for the answer. Don't call it again in this run: finish what you can without it. Your next run is told the answer and calls it with exactly the same input.`;
  }

  protected async rejectionOf({ action }: ApprovalCall, { questionId }: ActionApprovalRecord): Promise<string> {
    return `${action.name} didn't run: a person rejected this call in ${questionId}. Go on without it and say so in your result.`;
  }

  protected override holdFor(questionId: string): void {
    this.open.add(questionId);
  }

  protected override releaseFrom(questionId: string): void {
    this.open.delete(questionId);
  }
}
