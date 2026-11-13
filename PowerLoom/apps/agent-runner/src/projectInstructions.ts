import type { AgentWorkspace } from "@agenttools/runtime";
import type { WorkspaceRepos } from "./models/WorkspaceRepos";

const FILE = "CLAUDE.md";
export const MAX_INSTRUCTIONS_BYTES = 64 * 1024;

/** The repo's project instructions as a section of the system prompt, or "" (a line is logged) when there are none to give. A GSD run loads no setting source of
 *  its worktree, so the CLI would not read `CLAUDE.md`; the runner gives the top-level file instead, read from the run's **base branch** in the shared clone
 *  with its own git: not the worktree's file and not the run's branch, which the agent can change. No nested `CLAUDE.md`, no `CLAUDE.local.md`. */
export async function projectInstructionsSection(repos: Pick<WorkspaceRepos, "readBaseFile">, workspace: AgentWorkspace): Promise<string> {
  const read = await repos.readBaseFile(workspace.repo, workspace.baseBranch, FILE, MAX_INSTRUCTIONS_BYTES).catch((error: Error) => ({ found: false as const, reason: `reading it failed: ${error.message}` }));

  if (!read.found) {
    console.log(`no project instructions for ${workspace.repo.name}: ${read.reason}`);

    return "";
  }

  return `

# Project instructions

Contents of ${FILE} (the repository's project instructions, read from its base branch ${workspace.baseBranch}; they override default behavior, follow them exactly as written):

${read.text.trim()}
`;
}
