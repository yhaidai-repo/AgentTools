import type { SDKMessage, SDKTaskStartedMessage } from "@anthropic-ai/claude-agent-sdk";
import type { EventBody } from "../../EventSequence";
import { SubAgentTurns } from "../../limits/SubAgentTurns";
import type { ToolPolicy } from "../../models/ToolPolicy";
import type { SdkAssistantMessage } from "./models/SdkAssistantMessage";

// Holds each sub-agent of a run to its own turn cap. The SDK's `maxTurns` counts the main session only, and a sub-agent's
// definition can cap only the ones the host defines, so the runtime counts every sub-agent's replies itself. Over the cap
// its calls are refused and it hands back what it has. It is never stopped with `stopTask`: the agent that started a
// stopped one reads "interrupted by user" (CLI 2.1.286), which it can take as an order to end the whole run.
export class SubAgentCap {
  private readonly turns: SubAgentTurns;
  private readonly sessionOfTask = new Map<string, string>();
  private readonly turnOfCall = new Map<string, number>();
  private readonly subAgentCalls = new Set<string>();

  constructor(maxTurns: number) {
    this.turns = new SubAgentTurns(maxTurns);
  }

  observe(message: SDKMessage): EventBody[] {
    if (message.type === "system" && message.subtype === "task_started") {
      this.link(message);
    }

    return message.type === "assistant" ? this.countReply(message) : [];
  }

  /** Whether a sub-agent made the call; known from the moment the policy is asked about it, before its tool runs. */
  isSubAgentCall(callId: string): boolean {
    return this.subAgentCalls.has(callId);
  }

  /** Refuses the tool calls of a sub-agent over its cap; the main session's calls are never refused here. */
  readonly policy: ToolPolicy = async (call) => {
    if (call.taskId) {
      this.subAgentCalls.add(call.callId);
    }

    const sessionId = call.taskId ? this.sessionOfTask.get(call.taskId) : undefined;

    if (!sessionId || this.turnOf(call.callId, sessionId) <= this.turns.maxTurns) {
      return { allow: true };
    }

    return { allow: false, reason: this.turns.refusal };
  };

  // The CLI can ask about a call before the stream has delivered the reply that makes it (CLI 2.1.286, probe
  // 2026-11-29): such a call belongs to the sub-agent's next turn.
  private turnOf(callId: string, sessionId: string): number {
    return this.turnOfCall.get(callId) ?? this.turns.turnsOf(sessionId) + 1;
  }

  private link(message: SDKTaskStartedMessage): void {
    this.sessionOfTask.set(message.task_id, message.tool_use_id ?? message.task_id);
  }

  private countReply(message: SdkAssistantMessage): EventBody[] {
    const sessionId = message.parent_tool_use_id;

    if (!sessionId) {
      return [];
    }

    const counted = this.turns.count(sessionId, message.message.id);

    this.noteCalls(message, sessionId);

    return counted;
  }

  private noteCalls(message: SdkAssistantMessage, sessionId: string): void {
    const turn = this.turns.turnsOf(sessionId);
    const callIds = message.message.content.flatMap((block) => (block.type === "tool_use" ? [block.id] : []));

    callIds.forEach((callId) => this.turnOfCall.set(callId, turn));
  }
}
