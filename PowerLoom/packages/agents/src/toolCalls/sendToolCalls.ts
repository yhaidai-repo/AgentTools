import type { PowerLoomAnswer } from "../models/PowerLoomAnswer";
import { callPowerLoom } from "../powerloomPost";
import type { RunToolCallRecorder } from "./RunToolCallRecorder";

export interface ToolCallBatch {
  powerloomUrl: string;
  vault: string;
  agentId: string;
  runId: number;
}

// The one write of a run's tool calls: all of them in one request when the run's agent ended, through PowerLoom's API (the single
// write API). PowerLoom replaces what an earlier send of the run left, so a retry counts nothing twice. Whatever goes wrong is an
// answer, never an exception: the record is a diagnosis aid and must not change the run's outcome.
export async function sendToolCalls(batch: ToolCallBatch, recorder: RunToolCallRecorder, fetcher: typeof fetch = fetch): Promise<PowerLoomAnswer<{ stored: number }>> {
  recorder.endRun(new Date());

  if (recorder.calls.length === 0) {
    return { ok: true, value: { stored: 0 } };
  }

  return callPowerLoom<{ stored: number }>(batch.powerloomUrl, "PUT", `api/agent-runs/${batch.runId}/tool-calls`, { vault: batch.vault, agentId: batch.agentId, calls: recorder.calls }, fetcher);
}
