import type { RunOutput } from "./models/RunOutput";

export interface RecordedStep {
  runId: number;
  rootRunId: number | null;
  stepKey: string | null;
  outputs: RunOutput[];
}

// A PowerLoom that records the commit steps it is sent (tests of the code that builds them). `lines` answers each step; a
// `refusal` answers the next ones with a ProblemDetails of that status instead.
export function fakePowerLoom(answer: { lines?: string[]; results?: unknown[]; refusal?: { status: number; detail: string } } = {}) {
  const steps: RecordedStep[] = [];
  const fetcher = (async (input: Request | string | URL) => {
    const request = input as Request;
    const body = (await request.json()) as { rootRunId: number | null; stepKey: string | null; outputs: RunOutput[] };

    steps.push({ runId: Number(new URL(request.url).pathname.split("/")[3]), rootRunId: body.rootRunId, stepKey: body.stepKey, outputs: body.outputs });

    if (answer.refusal) {
      return new Response(JSON.stringify({ status: answer.refusal.status, detail: answer.refusal.detail }), { status: answer.refusal.status, headers: { "content-type": "application/problem+json" } });
    }

    return new Response(JSON.stringify({ replayed: false, results: answer.results ?? body.outputs.map(() => null), lines: answer.lines ?? [] }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  return { steps, fetcher };
}
