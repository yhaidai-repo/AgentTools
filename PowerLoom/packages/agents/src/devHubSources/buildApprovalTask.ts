import { decisionForm, renderHumanTaskBody, type HumanTaskData, type OutsideAccessContext } from "@powerloom/core";
import type { AgentDeps } from "../models/AgentDeps";
import { requestAccessVia } from "../tasks/taskStatusApi";
import { APPROVE_BUILD, REFUSE_BUILD, buildResource } from "./buildApproval";
import type { BuildApprovalSubject } from "./models/BuildApprovalSubject";

/** Why no task could ask: a chat session has no run to ask through. */
export const NO_RUN_TO_ASK = "a chat session has no run to ask a person through";

/** The task that asks a person to approve building this commit of an unpushed branch on this PC. PowerLoom writes it and the agent task's re-run anchor (POST /api/access-requests, the way an
 *  access request is written): one open task per vault, repo and commit, reused by a second ask. Only the web page's close by a person is an approval (isBuildApproved). */
export async function askForBuildApproval(deps: AgentDeps, context: OutsideAccessContext, subject: BuildApprovalSubject): Promise<{ id: string }> {
  if (context.runId === null) {
    throw new Error(NO_RUN_TO_ASK);
  }

  const resource = buildResource(subject.repo, subject.sha);
  const human = approvalTask(context, subject);
  const data = { ...human, accessRequest: { kind: resource.kind, resource: resource.resource, agentTaskId: context.taskId, target: resource.target } };
  const asked = await requestAccessVia(deps.powerloomUrl, {
    vault: context.vault, pbiId: context.pbiId, agentTaskId: context.taskId, runId: context.runId, kind: resource.kind, resource: resource.resource,
    title: `Approve building unpushed ${subject.repo}@${subject.sha.slice(0, 12)} on this PC`.slice(0, 120), body: renderHumanTaskBody(human), data,
  });

  return { id: asked.id };
}

export function codeSpan(text: string): string {
  const longestRun = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longestRun + 1);

  return `${fence} ${text} ${fence}`;
}

// The paths are the agent's own text: each is shown as one JSON string, so a newline or a control character in a name can't pass for task text.
export function approvalTask(context: OutsideAccessContext, subject: BuildApprovalSubject): HumanTaskData {
  const files = subject.files.map((file) => `- ${codeSpan(JSON.stringify(file).slice(1, -1))}`).join("\n");

  return {
    why: `${context.agentId} wants DevHub to build ${subject.branch} of ${subject.repo} at ${subject.sha} on this PC. The branch exists only in PowerLoom's runner and changes files that decide what a build or an agent runs.`,
    solves: `Lets ${context.agentId} finish ${context.taskId ?? "its task"}; it runs again when this task is closed. Approved code runs on this PC with your rights.`,
    steps: [{ action: `Read the changes to these files in ${subject.branch} at ${subject.sha} (git diff in PowerLoom's repo cache, or the Reviews page) and decide:\n${files}`, source: "other", resource: `${subject.repo}@${subject.sha}`, query: null, timeRange: null, reportBack: "Choose Approve or Don't build in the form" }],
    form: decisionForm("Approval", [APPROVE_BUILD, REFUSE_BUILD], "Why not"),
  };
}
