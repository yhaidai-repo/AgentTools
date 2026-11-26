import type { FlowWorkerRule } from "../flowWorkers/models/FlowWorkerRule";
import type { SessionRefusal } from "./models/SessionRefusal";

// Whom one run may message: the agents its Config lists or, in an orchestrated flow, the workers of its edges, each with its own
// number of messages.
export class WorkerAllowance {
  private readonly counted = new Map<string, number>();

  constructor(private readonly configured: string[], private readonly flowRules: FlowWorkerRule[] | null) {}

  /** Why a message to this worker must not be sent; null when it may. */
  refusalFor(workerId: string): SessionRefusal | null {
    return this.flowRules ? this.flowRefusalFor(workerId, this.flowRules) : this.configRefusalFor(workerId);
  }

  /** Whether the user must be asked about this worker before another message is sent to it. */
  needsApproval(workerId: string): boolean {
    return this.flowRules?.some((rule) => rule.workerId === workerId && rule.needsApproval === true) ?? false;
  }

  count(workerId: string): void {
    this.counted.set(workerId, this.countOf(workerId) + 1);
  }

  giveBack(workerId: string): void {
    this.counted.set(workerId, this.countOf(workerId) - 1);
  }

  private configRefusalFor(workerId: string): SessionRefusal | null {
    if (this.configured.includes(workerId)) {
      return null;
    }

    return { kind: "refused", reason: `"${workerId}" is not an agent you may start (your Config allows: ${this.configured.join(", ") || "none"})` };
  }

  private flowRefusalFor(workerId: string, rules: FlowWorkerRule[]): SessionRefusal | null {
    const rule = rules.find((candidate) => candidate.workerId === workerId);

    if (!rule) {
      const ids = rules.map((candidate) => candidate.workerId);

      return { kind: "refused", reason: `"${workerId}" is not an agent you may start (this flow's edges allow: ${ids.join(", ") || "none"})` };
    }

    return this.countOf(workerId) < rule.maxCalls ? null : usedUpRefusalOf(rule);
  }

  private countOf(workerId: string): number {
    return this.counted.get(workerId) ?? 0;
  }
}

function usedUpRefusalOf(rule: FlowWorkerRule): SessionRefusal {
  if (rule.refusal) {
    return { kind: rule.isAwaitingAnswer ? "approval" : "refused", reason: `"${rule.workerId}" can't be started: ${rule.refusal}` };
  }

  return { kind: "limit", reason: `you have sent "${rule.workerId}" the most messages this flow allows (${rule.maxCalls})` };
}
