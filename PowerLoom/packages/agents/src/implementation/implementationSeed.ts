import { roleModel } from "@agenttools/config";
import type { GsdSeed } from "@agenttools/runtime";
import type { BuildCommands } from "@powerloom/db";
import { codeRulesFiles, withCodeRulesSkill } from "../codeRules/codeRulesSkill";
import type { RunCodeRules } from "../codeRules/models/RunCodeRules";
import { modelOverridesFor } from "../gsd/modelOverridesFor";
import type { ImplementationModels } from "./models/ImplementationModels";
import { WORKTREE_SHELL_SKILL_FILE, worktreeShellSkills } from "./worktreeShellContract";

const EXECUTION_AGENTS = ["gsd-executor", "gsd-code-fixer", "gsd-debugger"];
const VERIFICATION_AGENTS = ["gsd-verifier", "gsd-code-reviewer", "gsd-integration-checker"];
const MAPPING_AGENTS = ["gsd-codebase-mapper", "gsd-pattern-mapper"];
// Verify-work plans its gap fixes in this run, so the planners get the rules too.
const CODE_RULE_AGENTS = [...EXECUTION_AGENTS, ...VERIFICATION_AGENTS, "gsd-planner", "gsd-plan-checker"];

// The run's models (user decision 2026-10-29, roles by provider since 2026-11-21): the strong model for the provider executes and
// verifies (Opus 5.5 on Claude), with what the task's `data.gsdModels` sets instead. The executor stays a per-run value, so a
// later trial can run executors on another model without a code change.
export function implementationModels(taskData: unknown, provider: string): ImplementationModels {
  const chosen = (taskData as { gsdModels?: Partial<Record<keyof ImplementationModels, unknown>> } | null)?.gsdModels ?? {};
  const strong = roleModel(provider, "strong");

  return { executor: chosenOr(chosen.executor, strong), verifier: chosenOr(chosen.verifier, strong) };
}

function chosenOr(chosen: unknown, fallback: string | null): string | null {
  return typeof chosen === "string" && chosen ? chosen : fallback;
}

// What the runner merges into the PBI worktree's .planning/config.json before the run: unattended execution in the
// run's own worktree (no executor worktrees, which the spike's runtime didn't isolate anyway), no auto-advance, the
// verifier on, questions as text, commit_docs off, the repo's build and test commands from the vault's settings,
// the worktree shell contract as a skill of every GSD sub-agent, and the code rules as a skill of those that plan, write,
// review or verify code. The planning run's keys stay (the preparer merges one level deep).
export function implementationSeed(models: ImplementationModels, commands: BuildCommands, provider: string, codeRules: RunCodeRules): GsdSeed {
  return {
    config: {
      mode: "yolo",
      model_overrides: modelOverrides(models, provider),
      commit_docs: false,
      workflow: { auto_advance: false, text_mode: true, use_worktrees: false, verifier: true, ...commandKeys(commands) },
      agent_skills: withCodeRulesSkill(worktreeShellSkills(), CODE_RULE_AGENTS, codeRules),
    },
    files: [WORKTREE_SHELL_SKILL_FILE],
    controlFiles: codeRulesFiles(codeRules),
  };
}

function modelOverrides(models: ImplementationModels, provider: string): Record<string, string> {
  return {
    ...modelOverridesFor(provider, Object.fromEntries(MAPPING_AGENTS.map((agent) => [agent, "fast" as const]))),
    ...assigned(EXECUTION_AGENTS, models.executor),
    ...assigned(VERIFICATION_AGENTS, models.verifier),
  };
}

function assigned(agents: string[], model: string | null): Record<string, string> {
  return model ? Object.fromEntries(agents.map((agent) => [agent, model])) : {};
}

// GSD's own keys for the commands; an unset command leaves GSD's default. The worktree's shell routes each to the sandbox
// as it is, so a configured command stays one command (or `cd <folder> && <command>`).
export function commandKeys(commands: BuildCommands): Record<string, string> {
  const keys: Record<string, string> = {};

  if (commands.build) {
    keys.build_command = commands.build;
  }

  if (commands.test) {
    keys.test_command = commands.test;
  }

  return keys;
}
