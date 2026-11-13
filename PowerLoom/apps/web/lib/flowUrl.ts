// The Flow app's address as the browser sees it (FLOW_URL; 127.0.0.1 so the vault cookie is shared): the header's link
// and the flow tag on a task.
export function flowUrl(): string {
  return (process.env.FLOW_URL ?? "http://127.0.0.1:3120").replace(/\/$/, "");
}

// Where an execution is in the Flow app; empty when Flow is not installed (the installer leaves FLOW_URL empty), so no view links to a
// page that doesn't exist.
export function flowExecutionUrl(executionId: string): string {
  const base = flowUrl();

  return base === "" ? "" : `${base}/executions/${encodeURIComponent(executionId)}`;
}
