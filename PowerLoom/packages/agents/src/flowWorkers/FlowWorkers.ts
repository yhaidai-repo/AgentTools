import { callNodeFor, callsOf, flowApprovalOf, permissionsOf } from "@powerloom/core";
import { sessionRulesOf } from "../agentSessions/flowSessionRules";
import { inTurns } from "../inTurns";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { NodeTaskSlot } from "../taskCreation/models/NodeTaskSlot";
import type { WorkerCallGuard } from "../taskCreation/models/WorkerCallGuard";
import { bodyWithDoneWhen } from "../taskCreation/taskBody";
import { NOBODY_ASKED_REASON, waitingReason } from "./approvalReasons";
import { isAutoEntry } from "./isAutoEntry";
import { isEntryTask } from "./isEntryTask";
import type { FlowWorkerRule } from "./models/FlowWorkerRule";
import type { OrchestratedCaller } from "./models/OrchestratedCaller";
import type { WorkerApproval } from "./models/WorkerApproval";
import type { WorkerApprovalDesk } from "./WorkerApprovalDesk";
import { workerRuleOf } from "./workerRuleOf";

// What one run of a task in an orchestrated flow may do with its workers, in live sessions and through tasks, and the approvals it
// asks for. The user's answers are read once, when the run begins: an approval counts from the task's next run.
export class FlowWorkers implements WorkerCallGuard {
  /** One task call is checked and noted at a time, so each one sees the calls noted before it. */
  readonly inTurn = inTurns();

  constructor(
    private readonly callerId: string,
    private readonly caller: OrchestratedCaller,
    private readonly approvals: WorkerApproval[],
    private readonly desk: WorkerApprovalDesk,
    private readonly readSlot: (assignee: string) => Promise<NodeTaskSlot | null>,
    private readonly readOpenCalls: () => Promise<string[]>,
    /** The worker tasks of the run's task that were not settled when the run began. */
    private readonly openAtStart: readonly string[] = [],
  ) {}

  /** The run is the Coordinator of an orchestrated flow: its task is the entry's own, by the entry node's key (isEntryTask), whatever the flow's
   *  mode. A task that only inherited the entry's node is not: it has no permission of the entry's, and a worker's tasks are its hand-offs, held for
   *  the Coordinator's yes (workerHandOffHold), so no worker rule or approval of this class applies to them. */
  get isCoordinator(): boolean {
    return isEntryTask(this.caller);
  }

  /** The run is the Coordinator of an Auto orchestrated flow (isAutoEntry). */
  get isAutoEntry(): boolean {
    return isAutoEntry(this.caller);
  }

  get executionId(): string {
    return this.caller.markers.flowExecutionId;
  }

  /** The agent of the node the Coordinator calls for tasks of `kind` (callNodeFor), null when its flow has none or the run is not a Coordinator's. */
  workerAgentFor(kind: string): string | null {
    const { definition, markers } = this.caller;

    return definition && this.isCoordinator ? callNodeFor(definition, markers.flowNodeId, kind)?.agent ?? null : null;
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

    return definition && this.isCoordinator ? sessionRulesOf(permissionsOf(definition, markers.flowNodeId), this.callerId, flowApprovalOf(definition), this.approvals) : [];
  }

  /** Asks the user about the worker (once per run) and says why nothing is sent now. */
  async askToCall(workerId: string, message: string): Promise<string> {
    const questionId = await this.desk.request({ workerId, message });

    return questionId === null ? NOBODY_ASKED_REASON : waitingReason(questionId);
  }

  /** Why a task must not be created now for the worker it is for, or null. A worker's hand-off to the next node is held, so what it names must
   *  exist already. */
  async taskRefusalOf(task: CreatedTask): Promise<string | null> {
    const rule = this.workerRuleFor(task.assignee);

    if (!rule) {
      return this.handOffRefusalOf(task);
    }

    const refusal = this.ownWaitRefusalOf(task) ?? await this.approvalRefusalOf(rule, taskMessageOf(task));

    return refusal === null ? null : `no task for "${rule.workerId}": ${refusal}`;
  }

  /** The kinds of task the Coordinator may create, from the execution's definition snapshot: every node it reaches, whatever run config its task
   *  was made with, so a task made before the flow reached further offers the same nodes as its live sessions. Null for any other run. */
  creatableKinds(): string[] | null {
    const { definition, markers } = this.caller;

    return definition && this.isCoordinator ? [...new Set(callsOf(definition, markers.flowNodeId).map((call) => call.node.kind))] : null;
  }

  /** Why a call to the worker that no task of the flow's edges stands for (the review's fix task) must not be made now: an Ask flow asks the user the
   *  first time and waits for their answer. Null when it may be made. */
  async callRefusalOf(workerId: string, message: string): Promise<string | null> {
    const { definition } = this.caller;
    const rule = workerRuleOf(workerId, definition ? flowApprovalOf(definition) : "ask", this.approvals.find((approval) => approval.workerId === workerId));
    const refusal = await this.approvalRefusalOf(rule, message);

    return refusal === null ? null : `no call to "${workerId}": ${refusal}`;
  }

  /** Whether any of the tasks is for a worker of the flow: the run waits for it once it commits. */
  callsWorker(tasks: readonly CreatedTask[]): boolean {
    return tasks.some((task) => this.workerRuleFor(task.assignee) !== null);
  }

  /** The tasks the run called a worker with, as its commit wrote them (`taskIds` in the order of `tasks`), each once. */
  workerTasksOf(tasks: readonly CreatedTask[], taskIds: readonly string[]): string[] {
    const called = tasks.flatMap((task, index) => (taskIds[index] && this.workerRuleFor(task.assignee) ? [taskIds[index]] : []));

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

  // The rule of the worker a task of the kind is for (callNodeFor); null when no edge leads to such a node, or the run is a worker's.
  private workerRuleFor(kind: string): FlowWorkerRule | null {
    const { definition, markers } = this.caller;
    const node = definition && this.isCoordinator ? callNodeFor(definition, markers.flowNodeId, kind) : null;

    if (!definition || !node) {
      return null;
    }

    return workerRuleOf(node.agent, flowApprovalOf(definition), this.approvals.find((approval) => approval.workerId === node.agent));
  }

  // A worker's hand-off is written when it is approved, after this run: it can't name what this run creates (new:<n>), which doesn't exist then.
  private handOffRefusalOf(task: CreatedTask): string | null {
    const { definition, markers } = this.caller;
    const isHandOff = definition !== null && callNodeFor(definition, markers.flowNodeId, task.assignee) !== null;
    const names = [...task.dependsOn, ...(task.handoff?.package.refs.items ?? [])];

    return isHandOff && names.some((name) => name.startsWith("new:")) ? "a hand-off to the next node starts after the Coordinator approves it, so it can't depend on or name what this run creates (new:<n>): name items that exist already" : null;
  }

  // The caller waits for every task it calls a worker with, so one that waited for the caller in turn would never start.
  private ownWaitRefusalOf(task: CreatedTask): string | null {
    const { taskId } = this.caller;

    return task.dependsOn.includes(taskId) ? `depends_on names your own task ${taskId}, which waits for the task you create: leave it out` : null;
  }

  private async approvalRefusalOf(rule: FlowWorkerRule, message: string): Promise<string | null> {
    if (rule.needsApproval) {
      return this.askToCall(rule.workerId, message);
    }

    return rule.refusal;
  }
}

function taskMessageOf(task: CreatedTask): string {
  return `A task: ${task.title}\n\n${bodyWithDoneWhen(task.goal, task.doneWhen)}`;
}
