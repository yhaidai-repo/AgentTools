import type { GsdSeed, GsdSeedFile } from "@agenttools/runtime";
import type { BuildCommands } from "@powerloom/db";
import { commandKeys } from "../implementation/implementationSeed";
import { WORKTREE_SHELL_SKILL_FILE, worktreeShellSkills } from "../implementation/worktreeShellContract";

const ORCHESTRATOR_MODEL = "claude-opus-5-5";
const FAN_OUT_MODEL = "claude-haiku-5-5";

// The file the agent starts GSD from (/gsd-new-project --auto @.planning/PBI.md); written again on every run, so a run
// after answered questions plans from the answers.
export const PBI_CONTEXT_FILE = "PBI.md";

// Model per GSD sub-agent (user decision 2026-10-29): Opus 5.5 where the plan is decided and checked, Haiku 5.5 for the
// mapping and research fan-out. The orchestrator is the PowerLoom agent's own model. Full ids, so GSD's tiers can't move
// them to another model.
const MODEL_OVERRIDES: Record<string, string> = {
  "gsd-planner": ORCHESTRATOR_MODEL,
  "gsd-plan-checker": ORCHESTRATOR_MODEL,
  "gsd-roadmapper": ORCHESTRATOR_MODEL,
  "gsd-codebase-mapper": FAN_OUT_MODEL,
  "gsd-pattern-mapper": FAN_OUT_MODEL,
  "gsd-phase-researcher": FAN_OUT_MODEL,
  "gsd-project-researcher": FAN_OUT_MODEL,
  "gsd-research-synthesizer": FAN_OUT_MODEL,
  "gsd-assumptions-analyzer": FAN_OUT_MODEL,
};

// Unattended planning: yolo and coarse phases, the plan checker on, no auto-advance into execution, questions as text
// (the run has no AskUserQuestion), no background planner watch loop, which ended the spike's turns while it waited, and
// the worktree shell contract as a skill of every GSD sub-agent.
const PLANNING_CONFIG: Record<string, unknown> = {
  mode: "yolo",
  granularity: "coarse",
  model_profile: "adaptive",
  model_overrides: MODEL_OVERRIDES,
  commit_docs: false,
  planner: { stall_detection_enabled: false },
  agent_skills: worktreeShellSkills(),
};

const PLANNING_WORKFLOW: Record<string, unknown> = { research: true, plan_check: true, auto_advance: false, text_mode: true, skip_discuss: false };

// GSD's sub-agents learn the shell from this skill, not from the planning prompt: in a planning run the build tools are
// refused (planningShellRefusal), so they hear it before they try.
const PLANNING_SHELL_LINE = "- In a planning run, build tools (dotnet, deno, npm and the like) are refused: don't build, test or probe the toolchain. Verify steps use .planning/config.json's workflow.build_command and workflow.test_command as they are.\n";

export const PLANNING_SHELL_SKILL_FILE: GsdSeedFile = { ...WORKTREE_SHELL_SKILL_FILE, content: `${WORKTREE_SHELL_SKILL_FILE.content}${PLANNING_SHELL_LINE}` };

// What the runner writes into the PBI worktree's .planning/ before the run's first GSD command. The repo's build and test
// commands go in as GSD's own keys, so the planner grounds its verify steps on them instead of probing the toolchain.
export function planningSeed(pbiContext: string, commands: BuildCommands): GsdSeed {
  const config = { ...PLANNING_CONFIG, workflow: { ...PLANNING_WORKFLOW, ...commandKeys(commands) } };

  return { config, files: [{ path: PBI_CONTEXT_FILE, content: pbiContext }, PLANNING_SHELL_SKILL_FILE] };
}
