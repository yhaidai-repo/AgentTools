import { appHref } from "@powerloom/ui";

// The web app's address for the links into it (header, task, agent and PBI pages); 127.0.0.1 so the vault cookie is
// shared. Server-side only: the pages put the finished URLs into what they send to the browser.
export function webUrl(): string {
  return (process.env.WEB_URL ?? "http://127.0.0.1:3100").replace(/\/$/, "");
}

// A page of the web app, or Flow's not-installed page when Management was not chosen at installation.
export function managementHref(path: string): string {
  return appHref("management", webUrl(), path);
}

// The path in the web app of a PBI's latest result of a kind (refinement, plan, build, design or estimate).
export function pbiResultPath(adoId: number, kind: string): string {
  return `/results/${kind}/PBI-${adoId}`;
}

// A task's page in Flow (it has no PBI redirect: a task of a PBI opens here too).
export function taskUrl(itemId: string): string {
  return `/tasks/${encodeURIComponent(itemId)}`;
}

// An execution's page in Flow.
export function executionUrl(executionId: string): string {
  return `/executions/${encodeURIComponent(executionId)}`;
}

// An execution's page at the result its task wrote (the card of that task there carries the anchor).
export function resultAnchor(taskId: string): string {
  return `result-${taskId}`;
}

export function resultUrl(executionId: string, taskId: string): string {
  return `${executionUrl(executionId)}#${resultAnchor(taskId)}`;
}

// A run's page in Flow.
export function runUrl(runId: number): string {
  return `/runs/${runId}`;
}

export function agentUrl(agentId: string): string {
  return managementHref(`/agents/${encodeURIComponent(agentId)}`);
}

// A PBI's page in Flow.
export function pbiUrl(adoId: number): string {
  return `/pbis/${adoId}`;
}
