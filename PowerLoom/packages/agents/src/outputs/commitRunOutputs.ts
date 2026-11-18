import { createPowerLoomClient, problemDetail } from "@powerloom/client";
import type { CommittedOutputs } from "./models/CommittedOutputs";
import type { RunOutput } from "./models/RunOutput";
import type { RunStep } from "./models/RunStep";

// The one way a run's commit reaches the database (single write API): PowerLoom applies the step's outputs in one transaction
// and journals it, so a retried step writes nothing twice. `step` is null for the outputs that replace what they write (a PBI's
// skills, pages, test cases, work branch), which belong to no journal and, with run 0, to no run. A refusal throws: a commit that
// can't be written fails the run, as the database error it replaces did.
export async function commitRunOutputs(powerloomUrl: string, runId: number, step: RunStep | null, outputs: RunOutput[], fetcher?: typeof fetch): Promise<CommittedOutputs> {
  const client = createPowerLoomClient(powerloomUrl, fetcher);
  const { data, error, response } = await client.POST("/api/runs/{runId}/outputs", {
    params: { path: { runId } },
    body: { rootRunId: step?.rootRunId ?? null, stepKey: step?.stepKey ?? null, outputs: outputs.map((output) => ({ kind: output.kind, payload: output.payload })) },
  });

  if (!data) {
    throw new Error(`PowerLoom refused the run outputs (${outputs.map((output) => output.kind).join(", ")}): ${problemDetail(error, response)}`);
  }

  return { replayed: data.replayed, results: data.results, lines: data.lines };
}
