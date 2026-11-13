import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { withShellEnvironment } from "@agenttools/runtime";
import type { PlanningInspector } from "./PlanningInspector";

const run = promisify(execFile);

// GSD's local install puts its tools here (GsdWorktreePreparer installs with --local --claude).
export const GSD_TOOLS = join(".claude", "gsd-core", "bin", "gsd-tools.cjs");
const INSPECT_TIMEOUT_MS = 60_000;
const INSPECT_MAX_BUFFER = 20 * 1024 * 1024;

/** Runs the tool in the runner's own process, with the minimal environment of an agent's shell. Only for development and tests (AGENT_SHELL_LOCAL=1): the file is a worktree's, and the runner holds every secret. */
export const localPlanningInspector: PlanningInspector = async (worktree) => {
  const { stdout } = await withShellEnvironment((env) => run(process.execPath, [join(worktree, GSD_TOOLS), "planning", "inspect"], { cwd: worktree, timeout: INSPECT_TIMEOUT_MS, maxBuffer: INSPECT_MAX_BUFFER, env }));

  return JSON.parse(stdout);
};
