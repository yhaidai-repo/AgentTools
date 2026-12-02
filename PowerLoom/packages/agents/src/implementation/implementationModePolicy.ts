import type { ToolPolicy, ToolPolicyCall, ToolPolicyDecision } from "@agenttools/runtime";
import type { PlanModeLevel } from "@powerloom/db";
import { isGsdStep } from "../work/gsdStep";

const SUBAGENT_TOOL = "Agent";
const TRIVIAL_REFUSED_STEPS = ["quick", "execute-phase", "verify-work"];
const MEDIUM_REFUSED_STEPS = ["quick", "execute-phase", "plan-phase", "new-project"];
const MEDIUM_SUBAGENTS = ["gsd-executor", "gsd-verifier", "gsd-code-reviewer", "gsd-code-fixer"];
const EXECUTOR = "gsd-executor";
const MEDIUM_EXECUTOR_LIMIT = 2;

type Refusal = Extract<ToolPolicyDecision, { allow: false }>;

// What an implementation run may call of GSD in the mode planning stored (KI-039): trivial builds without GSD's execute,
// verify and quick steps or any sub-agent, medium with one gsd-executor and a verifier, large with the full path. The
// run never chooses its mode again, so a step of another mode is refused with what to do in this one. Add it after
// implementationPolicy, which every build keeps; a medium run's executor count lives in this policy, one per run.
export function implementationModePolicy(level: PlanModeLevel): ToolPolicy {
  if (level === "trivial") {
    return (call) => trivialRefusal(call) ?? { allow: true };
  }

  if (level === "medium") {
    return mediumPolicy();
  }

  return () => ({ allow: true });
}

function trivialRefusal(call: ToolPolicyCall): Refusal | null {
  if (call.name === SUBAGENT_TOOL) {
    return refusal(call, "this is a trivial change (plan mode): edit the files the plan names yourself, commit, then build and test in the sandbox and write_implementation.");
  }

  const step = TRIVIAL_REFUSED_STEPS.find((name) => isGsdStep(call, name));

  return step ? refusal(call, `GSD's ${step} step is not used for a trivial change (plan mode): edit the files the plan names directly (gsd-fast is allowed), commit, then build and test in the sandbox and write_implementation.`) : null;
}

// One policy per run: the executor count is the run's.
function mediumPolicy(): ToolPolicy {
  const executorCalls = new Set<string>();

  return (call) => mediumStepRefusal(call) ?? mediumSubAgentRefusal(call, executorCalls) ?? { allow: true };
}

function mediumStepRefusal(call: ToolPolicyCall): Refusal | null {
  const step = MEDIUM_REFUSED_STEPS.find((name) => isGsdStep(call, name));

  return step ? refusal(call, `GSD's ${step} step is not used for a medium change (plan mode): run the plan's quick task with one gsd-executor sub-agent, then build and test in the sandbox, then one gsd-verifier.`) : null;
}

function mediumSubAgentRefusal(call: ToolPolicyCall, executorCalls: Set<string>): Refusal | null {
  if (call.name !== SUBAGENT_TOOL) {
    return null;
  }

  const type = subAgentType(call);

  if (!type || !MEDIUM_SUBAGENTS.includes(type)) {
    return refusal(call, `a medium change (plan mode) uses only ${MEDIUM_SUBAGENTS.join(", ")} as sub-agents: use one gsd-executor for the plan, then gsd-verifier, and do anything else yourself.`);
  }

  if (type !== EXECUTOR) {
    return null;
  }

  executorCalls.add(call.callId);

  return executorCalls.size > MEDIUM_EXECUTOR_LIMIT ? refusal(call, `a medium change (plan mode) runs gsd-executor at most ${MEDIUM_EXECUTOR_LIMIT} times: finish what is left yourself, then build and test.`) : null;
}

function subAgentType(call: ToolPolicyCall): string | null {
  const type = ((call.input ?? {}) as Record<string, unknown>).subagent_type;

  return typeof type === "string" ? type.trim() : null;
}

function refusal(call: ToolPolicyCall, reason: string): Refusal {
  return { allow: false, reason: `${call.name} was blocked: ${reason}` };
}
