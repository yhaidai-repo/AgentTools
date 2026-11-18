import type { AgentEvent } from "@agenttools/runtime";
import { scrubSecrets } from "../secrets/secretPatterns";
import type { RecordedToolCall } from "./models/RecordedToolCall";

type ToolCall = Extract<AgentEvent, { type: "tool_call" }>;
type ToolResult = Extract<AgentEvent, { type: "tool_result" }>;

/** The longest error text kept for a failed call. */
export const MAX_ERROR_CHARS = 300;

/** The most calls kept for one run; PowerLoom refuses a batch over it. */
export const MAX_RECORDED_CALLS = 5000;

const NO_RESULT = "no result: the run ended";

// Notes every tool call of a run from its events: the tool's name, whether it worked, how long it took and, for a failure, a
// short error text, scrubbed of anything that looks like a secret before it is cut. Never the call's input (it can hold a secret) and never what a call returned. The run's agent sends the
// notes once, when it ends (sendToolCalls).
export class RunToolCallRecorder {
  private readonly pending = new Map<string, ToolCall>();
  private readonly recorded: RecordedToolCall[] = [];

  get calls(): readonly RecordedToolCall[] {
    return this.recorded;
  }

  observe(event: AgentEvent): void {
    if (event.type === "tool_call") {
      this.pending.set(event.callId, event);
    }

    if (event.type === "tool_result") {
      this.finish(event);
    }
  }

  // A call that never got a result (aborted, timed out) is a failed one, so it is not lost.
  endRun(endedAt: Date): void {
    for (const call of this.pending.values()) {
      this.note(call, false, NO_RESULT, endedAt);
    }

    this.pending.clear();
  }

  private finish(result: ToolResult): void {
    const call = this.pending.get(result.callId);

    if (!call) {
      return;
    }

    this.pending.delete(result.callId);
    this.note(call, !result.isError, result.isError ? result.output : null, result.at);
  }

  private note(call: ToolCall, ok: boolean, error: string | null, endedAt: Date): void {
    if (this.recorded.length >= MAX_RECORDED_CALLS) {
      return;
    }

    this.recorded.push({ tool: call.name, ok, durationMs: Math.max(0, endedAt.getTime() - call.at.getTime()), error: error === null ? null : scrubSecrets(error).slice(0, MAX_ERROR_CHARS), at: call.at.toISOString() });
  }
}
