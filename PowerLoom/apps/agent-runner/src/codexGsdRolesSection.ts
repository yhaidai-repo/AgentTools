import { readdir } from "node:fs/promises";
import { join } from "node:path";

const ROLES_FOLDER = ".codex/agents";
const ROLE_FILE = /^(gsd-[a-z0-9-]+)\.toml$/;

const DISPATCH = [
  "# GSD roles on Codex",
  "",
  "`spawn_agent` has no `agent_type` field here, so PowerLoom starts each GSD role as a generic sub-agent that loads the role's file. This is the supported way, not a failure or a reduced fallback: don't call `failure_report` for it and don't label its results. It replaces what GSD's skills say about typed dispatch and their generic-agent workaround (looking for `agent_type`, finding the Codex config root, failing closed without typed dispatch). PowerLoom asks you to start these sub-agents: never do a role's work yourself instead of starting it.",
  "",
  "If your task says you are a GSD sub-agent, the rest of this section is not for you: do your role's work yourself and start no sub-agent.",
  "",
  'Wherever GSD says `Agent(subagent_type="<role>", prompt=…)` or `Task(subagent_type="<role>", prompt=…)`:',
  "",
  '1. Call `spawn_agent` with `fork_turns: "none"`, a `task_name` of lowercase letters, digits and underscores that no earlier sub-agent of this run has (e.g. `gsd_executor_01_02`), and this `message`:',
  "",
  "   You are the GSD sub-agent <role>. First read <role file> with Read: the `developer_instructions` in it are your instructions, follow them. Then do this task:",
  "   <the whole prompt GSD gives for this sub-agent, unchanged>",
  "",
  "   Leave `model` out. Pass `reasoning_effort` only when GSD resolved one for the role and the field is offered.",
  "2. Call `wait_agent` until that sub-agent's `FINAL_ANSWER` arrives, or it ends as failed or cancelled; any other message or status is not its result, so wait again. For sub-agents GSD runs in parallel, start them all, then wait for each.",
  "3. Its final answer is the role's return: read GSD's markers in it (such as `## VERIFICATION PASSED` or `## CHECKPOINT REACHED`) and the files it says it wrote. Then call `close_agent` when it is offered.",
  "",
  "The role files, relative to the worktree:",
].join("\n");

/** The section of a Codex run's system prompt that says how to start GSD's roles, with the file of every role the prepared worktree has; "" (a line is logged)
 *  when it has none. Read right after the install, before the agent can write anything. */
export async function codexGsdRolesSection(worktree: string): Promise<string> {
  const roles = await rolesIn(worktree);

  if (roles.length === 0) {
    console.warn(`no GSD role files in ${join(worktree, ROLES_FOLDER)}: the run is not told how to start GSD's roles`);

    return "";
  }

  const files = roles.map((role) => `- ${role}: ${ROLES_FOLDER}/${role}.toml`).join("\n");

  return `\n\n${DISPATCH}\n\n${files}\n`;
}

// Plain files only: a link is never listed.
async function rolesIn(worktree: string): Promise<string[]> {
  const entries = await readdir(join(worktree, ROLES_FOLDER), { withFileTypes: true }).catch(() => []);

  return entries.flatMap((entry) => (entry.isFile() ? (ROLE_FILE.exec(entry.name)?.slice(1) ?? []) : [])).sort();
}
