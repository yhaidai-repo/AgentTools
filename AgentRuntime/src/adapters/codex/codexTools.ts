import type { AgentRequest } from "../../models/AgentRequest";
import type { ToolDefinition } from "../../models/ToolDefinition";
import type { ToolPolicy } from "../../models/ToolPolicy";
import { allPolicies } from "../claude/allPolicies";
import { realPathGuard } from "../claude/realPathGuard";
import { secretsGuard } from "../claude/secretsGuard";
import { workspaceGuard } from "../claude/workspaceGuard";
import { guardedTools } from "./guardedTools";
import { worktreeTools } from "./worktreeTools";

/** What the run's MCP server offers: the request's tools, and, for a run in its own folder, the worktree tools its grants allow. Every call passes the run's
 *  policies first (secrets, folder, the request's own), as in a Claude run; the commands then run in the request's shell host and the files in its file
 *  host, which are the run's sandbox. */
export function codexTools(request: AgentRequest, signal: AbortSignal): ToolDefinition<any>[] {
  const folder = request.cwd;
  const grants = request.capabilities ?? {};
  const policy = allPolicies(toolPolicies(request, folder));
  const own = guardedTools(request.tools, policy);

  if (!folder) {
    return own;
  }

  return [...own, ...worktreeTools({ cwd: folder, read: grants.readCode === true, edit: grants.editCode === true, shell: grants.shell === true, policy, signal, files: request.fileHost ?? null, host: request.shellHost ?? null, route: request.shellRoute ?? null })];
}

// A run with worktree tools always gets the secrets guard, one that writes also the guard of its folder; the request's own policy comes on top of them, never instead.
function toolPolicies(request: AgentRequest, folder: string | undefined): ToolPolicy[] {
  const grants = request.capabilities ?? {};
  const hasFileTools = Boolean(folder) && (grants.readCode === true || grants.editCode === true || grants.shell === true);
  const writes = Boolean(folder) && (grants.editCode === true || grants.shell === true);
  const guards = [...(hasFileTools ? [secretsGuard] : []), ...(hasFileTools && folder ? [realPathGuard(folder)] : []), ...(writes && folder ? [workspaceGuard(folder)] : [])];

  return request.toolPolicy ? [...guards, request.toolPolicy] : guards;
}
