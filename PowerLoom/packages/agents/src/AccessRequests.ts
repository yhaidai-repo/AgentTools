import { decisionForm, renderHumanTaskBody, type HumanTaskData } from "@powerloom/core";
import { requestAccessVia } from "./tasks/taskStatusApi";
import type { AccessRequest } from "./models/AccessRequest";
import type { OutsideAccessContext } from "./models/OutsideAccessContext";
import type { OutsideResource } from "./models/OutsideResource";

type ItemData = { accessRequest?: { kind: string; resource: string; agentTaskId: string | null } };

// The fix a person makes per kind: what the human task asks for.
const FIXES: Record<string, string> = {
  sql: "Configuration → Data → Read SQL (or Local SQL): Test the connection; the server refused its login. Fix the login or the connection string, or grant the login db_datareader (db_datawriter for Local SQL).",
  confluence: "Configuration → Integrations → Confluence: Test the connection (the account email and API token), and check that the account may see the page.",
  azure: "Configuration → Integrations → Azure: sign in again with your account (the sign-in expired or was refused), or the account has no read role on the resource: ask an Azure admin for Reader on it.",
  cosmos: "Configuration → Integrations → Azure: sign in again with your account, or the account may not list the Cosmos DB account's keys: ask an Azure admin for Cosmos DB Account Reader on it.",
  serviceBus: "Configuration → Integrations → Service Bus: the namespace refused its connection string (a rotated key or a policy without Listen); remove the namespace and add it again with a current Listen-only connection string.",
  mongo: "Configuration → Integrations → Azure: sign in again with your account, or the account may not list the Cosmos DB for MongoDB account's connection strings: ask an Azure admin for Cosmos DB Account Reader on it. A server added by connection string: its user or password was refused; remove it and add it again with a current read-only user's string.",
  ado: "Settings → Azure DevOps: check that the PAT has Work Items (Read) and Code (Read) and hasn't expired; save a new one if it lacks a scope or has expired.",
  github: "Settings → Repositories → GitHub: the token was refused or lacks a permission. Give it Contents and Pull requests (Read; Read and write for an agent with GitHub (write)) on the repo, or save a new one if it expired.",
  googleDrive: "Configuration → Data → Google Drive: sign in with Google again (the sign-in expired or was revoked), or the signed-in account may not see the file: share its folder with that account.",
};

// A tool refused for access becomes one human task with the fix (user decision 2026-10-13), written at once, and the agent task
// gets the anchor `rerunAfter` so it runs again once the task is closed. PowerLoom writes both (single write API, stage 2): one
// task per resource while it is open, so a second refusal, in this run or a later one, reuses it.
export class AccessRequests {
  constructor(private readonly powerloomUrl: string) {}

  async request(context: OutsideAccessContext, resource: OutsideResource, tool: string, reason: string): Promise<AccessRequest> {
    const data: HumanTaskData & ItemData = {
      why: `${context.agentId}'s ${tool} on ${resource.resource} was refused: ${reason.slice(0, 200)}`,
      solves: `Lets ${context.agentId} finish ${context.taskId ?? "its task"}; it runs again when this task is closed.`,
      steps: [{ action: FIXES[resource.kind] ?? `Restore ${context.agentId}'s access to ${resource.resource}.`, source: "portal", resource: `${resource.resource} (${resource.target})`, query: null, timeRange: null, reportBack: "Choose the result in the form" }],
      form: decisionForm("Access", ["Done", "Can't be done"], "Why it can't be done"),
      accessRequest: { kind: resource.kind, resource: resource.resource, agentTaskId: context.taskId },
    };

    return requestAccessVia(this.powerloomUrl, {
      vault: context.vault, pbiId: context.pbiId, agentTaskId: context.taskId, runId: context.runId, kind: resource.kind, resource: resource.resource,
      title: `Access to ${resource.resource} for ${context.agentId}`.slice(0, 120), body: renderHumanTaskBody(data), data,
    });
  }
}
