import type { ModelRole } from "@agenttools/config";
import type { GsdSeed, GsdSeedFile } from "@agenttools/runtime";
import type { BuildCommands } from "@powerloom/db";
import { modelOverridesFor } from "../gsd/modelOverridesFor";
import { commandKeys } from "../implementation/implementationSeed";
import { WORKTREE_SHELL_SKILL_FILE, worktreeShellSkills } from "../implementation/worktreeShellContract";

// The file the agent starts GSD from (/gsd-new-project --auto @.planning/PBI.md); written again on every run, so a run
// after answered questions plans from the answers.
export const PBI_CONTEXT_FILE = "PBI.md";

// Role per GSD sub-agent (user decision 2026-10-29, roles by provider since 2026-11-21): the strong model where the plan is decided
// and checked, the fast one for the mapping and research fan-out; the catalog says which model fills a role for the run's provider
// (Opus 5.5 and Haiku 5.5 on Claude). The orchestrator is the PowerLoom agent's own model. Full ids, so GSD's tiers can't move
// them to another model.
const PLANNING_ROLES: Record<string, ModelRole> = {
  "gsd-planner": "strong",
  "gsd-plan-checker": "strong",
  "gsd-roadmapper": "strong",
  "gsd-codebase-mapper": "fast",
  "gsd-pattern-mapper": "fast",
  "gsd-phase-researcher": "fast",
  "gsd-project-researcher": "fast",
  "gsd-research-synthesizer": "fast",
  "gsd-assumptions-analyzer": "fast",
};

// Unattended planning: yolo and coarse phases, the plan checker on, no auto-advance into execution, questions as text
// (the run has no AskUserQuestion), no background planner watch loop, which ended the spike's turns while it waited, and
// the worktree shell contract as a skill of every GSD sub-agent.
const PLANNING_CONFIG: Record<string, unknown> = {
  mode: "yolo",
  granularity: "coarse",
  model_profile: "adaptive",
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
export function planningSeed(pbiContext: string, commands: BuildCommands, provider: string): GsdSeed {
  const config = { ...PLANNING_CONFIG, model_overrides: modelOverridesFor(provider, PLANNING_ROLES), workflow: { ...PLANNING_WORKFLOW, ...commandKeys(commands) } };

  return { config, files: [{ path: PBI_CONTEXT_FILE, content: pbiContext }, PLANNING_SHELL_SKILL_FILE] };
}
