import type { AgentDefinition } from "@agenttools/config";
import { BROWSER_INTEGRATION } from "../browser/browserToolset";
import { DEVHUB_INTEGRATION } from "../devHubTools";
import { ESTIMATE_INTEGRATION } from "../estimate/estimateTool";
import { GITHUB_WRITE_INTEGRATION } from "../github/githubWriteTools";
import { REPORT_BUGS_INTEGRATION } from "../reportBug/reportBugsIntegration";
import { REPLY_TO_MAIL_INTEGRATION } from "../mailReply/replyToMailIntegration";
import { SANDBOX_INTEGRATION } from "../sandbox/sandboxTools";
import { LOCAL_MONGO_INTEGRATION } from "../localMongo/localMongoIntegration";
import { SQL_LOCAL_ADMIN_INTEGRATION } from "../sqlLocal/sqlLocalIntegration";
import { LOCAL_SQL_INTEGRATION } from "../sqlTools";
import { SCHEDULE_INTEGRATION } from "../workSchedule/scheduleIntegration";

// Grants a worker keeps for its own tasks but not in an agent session (stage 1: an answer is read-only work). Each of these
// either changes something outside PowerLoom, or holds something owned by a run (a sandbox, a browser case, a DevHub stack,
// a branch) that only a task run's end cleans up.
export const BLOCKED_IN_SESSION = [
  BROWSER_INTEGRATION,
  DEVHUB_INTEGRATION,
  SANDBOX_INTEGRATION,
  GITHUB_WRITE_INTEGRATION,
  LOCAL_SQL_INTEGRATION,
  LOCAL_MONGO_INTEGRATION,
  SQL_LOCAL_ADMIN_INTEGRATION,
  ESTIMATE_INTEGRATION,
  REPORT_BUGS_INTEGRATION,
  SCHEDULE_INTEGRATION,
  REPLY_TO_MAIL_INTEGRATION,
];

/** The tools that create work, hand it on or write outside the run: never in an agent session, whatever the worker's Config grants. */
export const TOOLS_NOT_IN_SESSION = ["hand_off", "task_create", "fact_propose", "vault_capture", "failure_report", "record_estimate", "bug_report", "mail_reply", "record_decision", "plan_update", "start_agent", "send_to_agent", "agent_status", "stop_agent"];

/** The worker as an agent session runs it: its Config without the grants above, no task types to create, nobody to start
 *  (a worker can't start agents further: no recursion in stage 1). */
export function sessionAgentOf(worker: AgentDefinition): AgentDefinition {
  const integrations = { ...(worker.capabilities.integrations ?? {}) };

  for (const key of BLOCKED_IN_SESSION) {
    integrations[key] = false;
  }

  return { ...worker, canAssign: [], canStartAgents: [], capabilities: { ...worker.capabilities, integrations } };
}
