import type { EventBody } from "../../EventSequence";
import { SubAgentTurns } from "../../limits/SubAgentTurns";
import type { ToolCallContext } from "../../models/ToolCallContext";
import type { ToolResult } from "../../models/ToolResult";
import { objectOf } from "./codexWindows";
import type { CodexSubAgentCall } from "./models/CodexSubAgentCall";

const UNKNOWN_CALLER = "A Codex tool call didn't name its thread in `_meta` as CLI 0.164.0 does: the sub-agent turn cap can't hold such calls.";

const SUB_AGENT_CONTEXT: ToolCallContext = { isSubAgent: true, progress: () => undefined };

// Holds each spawned thread of a Codex run to its own turn cap. A spawned thread sends no events to the run's stream and
// nothing outside it can end it, but every tool call it makes comes to the run's tool server and names its thread
// (`_meta`, CLI 0.164.0): over its cap those calls are refused. Its turns are the model replies that call a tool.
export class CodexSubAgentCap {
  private readonly turns: SubAgentTurns;
  private counted: EventBody[] = [];
  private hasWarned = false;

  constructor(maxTurns: number) {
    this.turns = new SubAgentTurns(maxTurns);
  }

  /** Counts the turn behind a tool call. The refusal when its sub-agent is over the cap; null otherwise, and for the
   *  main thread. */
  admit(meta: unknown): ToolResult | null {
    const call = this.subAgentCallOf(meta);

    if (!call) {
      return null;
    }

    this.counted.push(...this.turns.count(call.threadId, call.turnId));

    return this.turns.isOverCap(call.threadId) ? { text: this.turns.refusal, isError: true } : null;
  }

  /** What a tool is told of a sub-agent's call; nothing for the main thread's. */
  contextOf(meta: unknown): ToolCallContext | undefined {
    return this.subAgentCallOf(meta) ? SUB_AGENT_CONTEXT : undefined;
  }

  // Codex sub-agent sessions (session_start, their messages, session_end) would be emitted from here, read from their rollouts (CodexRollouts.findSpawned); not built, no sample on this PC.
  /** The turns counted since the last call, for the run's events. */
  drain(): EventBody[] {
    const counted = this.counted;

    this.counted = [];

    return counted;
  }

  // Null for the main thread's call, and for one whose `_meta` doesn't say who calls: the cap is off for it, said once.
  private subAgentCallOf(meta: unknown): CodexSubAgentCall | null {
    const { itemId, callId } = objectOf(meta);
    const caller = objectOf(objectOf(meta)["x-codex-turn-metadata"]);
    const turnId = itemId ?? callId;

    if (typeof caller.thread_source !== "string") {
      return this.unknownCaller();
    }

    if (caller.thread_source !== "subagent") {
      return null;
    }

    return typeof caller.thread_id === "string" && typeof turnId === "string" ? { threadId: caller.thread_id, turnId } : this.unknownCaller();
  }

  private unknownCaller(): null {
    if (!this.hasWarned) {
      console.warn(UNKNOWN_CALLER);
    }

    this.hasWarned = true;

    return null;
  }
}
