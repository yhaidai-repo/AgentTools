import { callNodeFor, flowApprovalOf, permissionsOf } from "@powerloom/core";
import { sessionRulesOf } from "../agentSessions/flowSessionRules";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { NodeTaskSlot } from "../taskCreation/models/NodeTaskSlot";
import type { WorkerCallGuard } from "../taskCreation/models/WorkerCallGuard";
import { bodyWithDoneWhen } from "../taskCreation/taskBody";
import { NOBODY_ASKED_REASON, waitingReason } from "./approvalReasons";
import { isAutoEntry } from "./isAutoEntry";
import type { FlowWorkerRule } from "./models/FlowWorkerRule";
import type { OrchestratedCaller } from "./models/OrchestratedCaller";
import type { WorkerApproval } from "./models/WorkerApproval";
import type { WorkerCall } from "./models/WorkerCall";
import type { WorkerApprovalDesk } from "./WorkerApprovalDesk";
import { workerRuleOf } from "./workerRuleOf";

// What one run of a task in an orchestrated flow may do with its workers, in live sessions and through tasks, and the approvals it
// asks for. The user's answers are read once, when the run begins: an approval counts from the task's next run.
export class FlowWorkers implements WorkerCallGuard {
  private lastTurn: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly callerId: string,
    private readonly caller: OrchestratedCaller,
    private readonly approvals: WorkerApproval[],
    private readonly desk: WorkerApprovalDesk,
    private readonly readSlot: (assignee: string) => Promise<NodeTaskSlot | null>,
    private readonly countStoredCalls: (nodeId: string) => Promise<number>,
    private readonly readOpenCalls: () => Promise<string[]>,
    /** The worker tasks of the run's task that were not settled when the run began. */
    private readonly openAtStart: readonly string[] = [],
  ) {}

  /** The run is the Coordinator of an Auto orchestrated flow (isAutoEntry). */
  get isAutoEntry(): boolean {
    return isAutoEntry(this.caller);
  }

  get executionId(): string {
    return this.caller.markers.flowExecutionId;
  }

  /** The worker tasks the run's task made in its execution that are not settled yet, earlier runs' included. */
  openCalls(): Promise<string[]> {
    return this.readOpenCalls();
  }

  /** Of the worker tasks that were open when the run began, the ones `stillOpen` no longer holds: they closed while it ran. */
  closedSinceStart(stillOpen: readonly string[]): string[] {
    return this.openAtStart.filter((id) => !stillOpen.includes(id));
  }

  /** The rules of live sessions; none when the flow can't be read. */
  get sessionRules(): FlowWorkerRule[] {
    const { definition, markers } = this.caller;

    return definition ? sessionRulesOf(permissionsOf(definition, markers.flowNodeId), this.callerId, flowApprovalOf(definition), this.approvals) : [];
  }

  /** Asks the user about the worker (once per run) and says why nothing is sent now. */
  async askToCall(workerId: string, message: string): Promise<string> {
    const questionId = await this.desk.request({ workerId, message });

    return questionId === null ? NOBODY_ASKED_REASON : waitingReason(questionId);
  }

  /** One task call is checked and noted at a time, so calls made together can't all pass the last allowed one. */
  inTurn<T>(call: () => Promise<T>): Promise<T> {
    const turn = this.lastTurn.then(call);

    this.lastTurn = turn.catch(() => undefined);

    return turn;
  }

  /** Why a task must not be created now for the worker it is for, or null. `noted`: what the run noted before. */
  async taskRefusalOf(task: CreatedTask, noted: readonly CreatedTask[]): Promise<string | null> {
    const call = this.workerCallOf(task.assignee);

    if (!call) {
      return null;
    }

    const refusal = this.ownWaitRefusalOf(task) ?? await this.limitRefusalOf(call, task, noted);

    return refusal === null ? null : `no task for "${call.rule.workerId}": ${refusal}`;
  }

  /** The tasks the run called a worker with, as its commit wrote them (`taskIds` in the order of `tasks`), each once. */
  workerTasksOf(tasks: readonly CreatedTask[], taskIds: readonly string[]): string[] {
    const called = tasks.flatMap((task, index) => (taskIds[index] && this.workerCallOf(task.assignee) ? [taskIds[index]] : []));

    return [...new Set(called)];
  }

  /** The worker's node when a task for it can join the node's one open task, read when the call is made. */
  async nodeTaskSlotOf(task: CreatedTask): Promise<NodeTaskSlot | null> {
    return this.readSlot(task.assignee);
  }

  /** The approval questions the run's task must wait for. */
  approvalWaits(): string[] {
    return this.desk.waits();
  }

  // The node a task of the kind is for (callNodeFor), with the rule of the task-mode edges to it; null when no edge leads to such a node.
  private workerCallOf(kind: string): WorkerCall | null {
    const { definition, markers } = this.caller;
    const node = definition ? callNodeFor(definition, markers.flowNodeId, kind) : null;

    if (!definition || !node) {
      return null;
    }

    const permissions = permissionsOf(definition, markers.flowNodeId).filter((permission) => permission.mode === "task" && permission.node.id === node.id);

    return { nodeId: node.id, rule: workerRuleOf(node.agent, permissions, flowApprovalOf(definition), this.approvals.find((approval) => approval.workerId === node.agent)) };
  }

  // The caller waits for every task it calls a worker with, so one that waited for the caller in turn would never start.
  private ownWaitRefusalOf(task: CreatedTask): string | null {
    const { taskId } = this.caller;

    return task.dependsOn.includes(taskId) ? `depends_on names your own task ${taskId}, which waits for the task you create: leave it out` : null;
  }

  // The bound holds across the caller's runs: the tasks earlier runs made are counted with the calls this one noted.
  private async limitRefusalOf({ nodeId, rule }: WorkerCall, task: CreatedTask, noted: readonly CreatedTask[]): Promise<string | null> {
    const made = await this.countStoredCalls(nodeId) + noted.filter((earlier) => earlier.assignee === task.assignee).length;

    return made < rule.maxCalls ? null : this.usedUpReasonOf(rule, task);
  }

  private async usedUpReasonOf(rule: FlowWorkerRule, task: CreatedTask): Promise<string> {
    if (rule.needsApproval) {
      return this.askToCall(rule.workerId, taskMessageOf(task));
    }

    return rule.refusal ?? `you have made the most task calls this flow allows it in one flow execution, earlier runs included (${rule.maxCalls})`;
  }
}

function taskMessageOf(task: CreatedTask): string {
  return `A task: ${task.title}\n\n${bodyWithDoneWhen(task.goal, task.doneWhen)}`;
}
