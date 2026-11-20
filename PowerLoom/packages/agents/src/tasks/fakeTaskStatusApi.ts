export interface StatusCall {
  action: "end" | "settle" | "recover-interrupted" | "access-requests";
  taskId: string | null;
  body: Record<string, unknown>;
}

// PowerLoom's task status endpoints as the tests of the code that calls them need them: it records each call and answers as the
// API does for a task in progress. `failedStatus` is what a failed end leaves (the API counts the attempts), `recovered` the tasks
// a recovery puts back, `access` the human task an access request makes.
export function fakeTaskStatusApi(answer: { failedStatus?: "open" | "blocked"; recovered?: string[]; access?: { id: string; created: boolean } } = {}) {
  const calls: StatusCall[] = [];
  const fetcher = (async (input: Request | string | URL) => {
    const request = input as Request;
    const [, , resource, id, action] = new URL(request.url).pathname.split("/");
    const body = (await request.json()) as Record<string, unknown>;

    if (resource === "access-requests") {
      calls.push({ action: "access-requests", taskId: null, body });

      return json(answer.access ?? { id: "HT-1-001", created: true });
    }

    if (id === "recover-interrupted") {
      calls.push({ action: "recover-interrupted", taskId: null, body });

      return json({ failedRunIds: [], taskIds: answer.recovered ?? [] });
    }

    calls.push({ action: action as StatusCall["action"], taskId: id, body });

    return json(action === "end" ? { applied: true, status: endStatus(body.outcome as string, answer.failedStatus), releasedDependents: [] } : { applied: true });
  }) as typeof fetch;

  return { calls, fetcher };
}

// A fetch that answers the status endpoints with `status` and every other request with `other`.
export function routedFetch(status: typeof fetch, other: typeof fetch): typeof fetch {
  return ((input: Request | string | URL, init?: RequestInit) => {
    const path = new URL((input as Request).url).pathname;
    const isStatus = /^\/api\/(tasks\/[^/]+\/(end|settle)|tasks\/recover-interrupted|access-requests)$/.test(path);

    return (isStatus ? status : other)(input, init);
  }) as typeof fetch;
}

function endStatus(outcome: string, failedStatus: "open" | "blocked" | undefined): string {
  const statuses: Record<string, string> = { done: "done", released: "open", blocked: "blocked", failed: failedStatus ?? "open" };

  return statuses[outcome];
}

function json(value: unknown): Response {
  return new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
}
