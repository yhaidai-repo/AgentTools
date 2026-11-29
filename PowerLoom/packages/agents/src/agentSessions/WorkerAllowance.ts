import type { FlowWorkerRule } from "../flowWorkers/models/FlowWorkerRule";
import type { SessionRefusal } from "./models/SessionRefusal";

// Whom one run may message: the agents its Config lists or, in an orchestrated flow, the workers of its edges. How often is the run's
// own limits' to bound (AgentSessions).
export class WorkerAllowance {
  constructor(private readonly configured: string[], private readonly flowRules: FlowWorkerRule[] | null) {}

  /** Why a message to this worker must not be sent; null when it may. */
  refusalFor(workerId: string): SessionRefusal | null {
    return this.flowRules ? this.flowRefusalFor(workerId, this.flowRules) : this.configRefusalFor(workerId);
  }

  /** Whether the user must be asked about this worker before another message is sent to it. */
  needsApproval(workerId: string): boolean {
    return this.flowRules?.some((rule) => rule.workerId === workerId && rule.needsApproval === true) ?? false;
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

    return rule.refusal === null ? null : heldRefusalOf(rule, rule.refusal);
  }
}

function heldRefusalOf(rule: FlowWorkerRule, refusal: string): SessionRefusal {
  return { kind: rule.isAwaitingAnswer ? "approval" : "refused", reason: `"${rule.workerId}" can't be started: ${refusal}` };
}
