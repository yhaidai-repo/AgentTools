// What PowerLoom's POST /api/access-requests takes: the human task that asks for the fix (data.accessRequest names the kind and the
// resource) and the agent task that waits for it.
export interface AccessRequestInput {
  vault: string;
  pbiId: number | null;
  agentTaskId: string | null;
  runId?: number | null;
  kind: string;
  resource: string;
  title: string;
  body?: string | null;
  data: object;
}
