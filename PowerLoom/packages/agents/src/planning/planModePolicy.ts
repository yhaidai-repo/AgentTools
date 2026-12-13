import type { ToolPolicyCall, ToolPolicyDecision } from "@agenttools/runtime";
import type { PlanMode } from "@powerloom/db";
import { gsdStepMatch, isGsdStep } from "../work/gsdStep";

type Refusal = Extract<ToolPolicyDecision, { allow: false }>;
type ModeRefusal = (call: ToolPolicyCall) => Refusal | null;

const SUBAGENT_TOOL = "Agent";
// GSD steps that build code: implementation runs them, planning never does.
const BUILD_STEPS = ["quick", "fast", "execute-phase"];
// The steps of GSD's phase path, the large plan's.
const PHASE_STEPS = ["new-project", "discuss-phase", "plan-phase"];
// GSD steps a run without the Skill tool (Codex) can name by file (isGsdStep): a Skill is matched by its `gsd-` prefix instead.
const KNOWN_STEPS = [...PHASE_STEPS, ...BUILD_STEPS, "verify-work", "ship", "progress", "next", "map-codebase"];
const GSD_SKILL = /(^|[:/])gsd[-:][\w-]+$/i;
// The sub-agents a medium plan may start, with how many times each.
const MEDIUM_AGENT_LIMITS: Record<string, number> = { "gsd-planner": 2, "gsd-plan-checker": 2 };

// What the plan's mode (plan_mode) leaves open to a planning run (KI-039): before plan_mode no GSD phase step and no
// sub-agent, a trivial plan no GSD step and no sub-agent, a medium plan the phase steps never and sub-agents only
// gsd-planner and gsd-plan-checker twice each, a large plan what planning always did. GSD's build steps are refused in
// every mode. The counts of the medium plan's sub-agents live in the returned function: one per run.
export function planModeRefusal(modeOf: () => PlanMode | undefined): ModeRefusal {
  const started = new Map<string, number>();

  return (call) => buildStepRefusal(call) ?? levelRefusal(call, modeOf(), started);
}

function levelRefusal(call: ToolPolicyCall, mode: PlanMode | undefined, started: Map<string, number>): Refusal | null {
  if (!mode) {
    return beforeModeRefusal(call);
  }

  if (mode.level === "trivial") {
    return trivialRefusal(call);
  }

  return mode.level === "medium" ? mediumRefusal(call, started) : null;
}

function buildStepRefusal(call: ToolPolicyCall): Refusal | null {
  const step = BUILD_STEPS.find((name) => isGsdStep(call, name));

  return step ? refusal(call, `GSD's ${step} builds code, and planning only plans: implementation builds it (matched ${gsdStepMatch(call, step)}). List skills freely; read a non-build skill by name. Plan with plan_mode trivial (a quick-format PLAN.md of your own) or medium (the gsd-planner sub-agent), then write_plan.`) : null;
}

function beforeModeRefusal(call: ToolPolicyCall): Refusal | null {
  if (call.name !== SUBAGENT_TOOL && !isPhaseStep(call)) {
    return null;
  }

  return refusal(call, "call plan_mode first: choose trivial, medium or large with the rubric of the planning checklist, then plan with what that mode allows.");
}

function trivialRefusal(call: ToolPolicyCall): Refusal | null {
  if (call.name !== SUBAGENT_TOOL && !isGsdCall(call)) {
    return null;
  }

  return refusal(call, "plan_mode is trivial: no GSD step and no sub-agent. Write the quick-format PLAN.md yourself in .planning/quick/<dir> and call write_plan with quick_task, or raise the mode with plan_mode if the work needs more than that.");
}

function mediumRefusal(call: ToolPolicyCall, started: Map<string, number>): Refusal | null {
  if (isPhaseStep(call)) {
    return refusal(call, "plan_mode is medium: the phase steps are for a large plan. Plan with the gsd-planner sub-agent in quick mode, or raise the mode to large with plan_mode.");
  }

  return call.name === SUBAGENT_TOOL ? mediumAgentRefusal(call, started) : null;
}

function mediumAgentRefusal(call: ToolPolicyCall, started: Map<string, number>): Refusal | null {
  const agent = Object.keys(MEDIUM_AGENT_LIMITS).find((name) => new RegExp(`(^|[:/])${name}$`, "i").test(subagentType(call)));

  if (!agent) {
    return refusal(call, "plan_mode is medium: the only sub-agents are gsd-planner and gsd-plan-checker, twice each. Do the rest yourself, or raise the mode to large with plan_mode.");
  }

  const count = started.get(agent) ?? 0;

  if (count >= MEDIUM_AGENT_LIMITS[agent]) {
    return refusal(call, `plan_mode is medium: ${agent} already ran ${count} times. Call write_plan with the plan you have and name what the checker still lists in checker_issues, or raise the mode to large with plan_mode.`);
  }

  started.set(agent, count + 1);

  return null;
}

function isPhaseStep(call: ToolPolicyCall): boolean {
  return PHASE_STEPS.some((step) => isGsdStep(call, step));
}

function isGsdCall(call: ToolPolicyCall): boolean {
  const skill = (call.input as { skill?: unknown } | null)?.skill;

  return call.name === "Skill" && typeof skill === "string" ? GSD_SKILL.test(skill.trim()) : KNOWN_STEPS.some((step) => isGsdStep(call, step));
}

function subagentType(call: ToolPolicyCall): string {
  const type = (call.input as { subagent_type?: unknown } | null)?.subagent_type;

  return typeof type === "string" ? type.trim() : "";
}

function refusal(call: ToolPolicyCall, reason: string): Refusal {
  return { allow: false, reason: `${call.name} was blocked: ${reason}` };
}
