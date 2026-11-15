import type { McpToolCallItem, ThreadEvent, ThreadItem, Usage } from "@openai/codex-sdk";
import type { EventBody } from "../../EventSequence";
import type { RunEndReason } from "../../models/RunEndReason";
import { isUsageLimitMessage } from "../../limits/isUsageLimitMessage";
import { usageLimitResetsAt } from "../../limits/usageLimitResetsAt";
import { toolResultText } from "../claude/MessageMapper";
import { neutralCodexToolName } from "./codexToolNames";
import { objectOf } from "./codexWindows";

export class CodexEventMapper {
  turns = 0;
  /** Tool calls the model has had answered (MCP, shell, web search, file changes). */
  toolCalls = 0;
  reason: RunEndReason = "failed";
  message: string | null = null;
  resetsAt: Date | null = null;
  /** True once the model answered with anything: an item (message, reasoning, tool call) or a finished turn. */
  hadModelActivity = false;
  threadId: string | null = null;
  usageComplete = false;
  private failed = false;
  private readonly calls = new Set<string>();
  private readonly completed = new Set<string>();

  constructor(private readonly model: string) {}

  map(event: ThreadEvent): EventBody[] {
    switch (event.type) {
      case "thread.started":
        this.threadId = event.thread_id;

        return [];
      case "turn.completed":
        this.hadModelActivity = true;
        this.usageComplete = true;
        this.reason = this.failed ? this.reason : "success";

        return [this.usage(event.usage)];
      case "turn.failed":
        return this.failure(event.error.message);
      case "error":
        return this.failure(event.message);
      case "item.started":
        this.hadModelActivity = true;
        this.usageComplete = false;
        return this.start(event.item);
      case "item.completed":
        this.hadModelActivity = true;
        this.usageComplete = false;
        return this.complete(event.item);
      case "turn.started":
        this.usageComplete = false;
        return [];
      default:
        return [];
    }
  }

  private start(item: ThreadItem): EventBody[] {
    if (this.calls.has(item.id)) {
      return [];
    }

    const call = toolCallOf(item);

    if (!call) {
      return [];
    }

    this.calls.add(item.id);

    return [call];
  }

  private complete(item: ThreadItem): EventBody[] {
    if (this.completed.has(item.id)) {
      return [];
    }

    this.completed.add(item.id);

    if (item.type === "agent_message") {
      this.turns++;

      return [{ type: "text", text: item.text }];
    }

    if (item.type === "error") {
      return isUsageLimitMessage(item.message) ? this.failure(item.message) : [{ type: "error", message: item.message }];
    }

    const start = this.start(item);
    const result = toolResultOf(item);

    if (!result) {
      return [];
    }

    this.toolCalls++;

    return [...start, result];
  }

  private usage(usage: Usage): EventBody {
    return {
      type: "usage",
      model: this.model,
      inputTokens: Math.max(0, usage.input_tokens - usage.cached_input_tokens),
      outputTokens: usage.output_tokens,
      cacheReadTokens: usage.cached_input_tokens,
      cacheWriteTokens: usage.cache_write_input_tokens ?? 0,
    };
  }

  // A usage limit stays the run's reason: the error that follows it (the turn failing, the CLI exiting) says nothing of
  // why, and would turn the limit into a failure the dispatcher retries at once.
  private failure(message: string): EventBody[] {
    this.noteFailure(message);

    return [{ type: "error", message }];
  }

  /** Records why the run failed: a limit once seen is kept, with the first message and the reset time it named. */
  noteFailure(message: string): void {
    const wasLimited = this.reason === "rate-limited" && this.failed;

    this.failed = true;

    if (wasLimited) {
      this.resetsAt ??= usageLimitResetsAt(message);

      return;
    }

    const isLimited = isUsageLimitMessage(message);

    this.reason = isLimited ? "rate-limited" : "failed";
    this.resetsAt = isLimited ? usageLimitResetsAt(message) : null;
    this.message = message;
  }
}

function toolCallOf(item: ThreadItem): EventBody | null {
  switch (item.type) {
    case "mcp_tool_call":
      return { type: "tool_call", callId: item.id, name: neutralCodexToolName(item.tool), input: item.arguments };
    case "web_search":
      return { type: "tool_call", callId: item.id, name: "web_search", input: { query: item.query } };
    case "command_execution":
      return { type: "tool_call", callId: item.id, name: "shell", input: { command: item.command } };
    case "file_change":
      // Not "apply_patch": that is a host tool's name (PowerLoom's sandbox), and a host tool logs itself.
      return { type: "tool_call", callId: item.id, name: "codex_apply_patch", input: { changes: item.changes } };
    case "agent_message":
    case "reasoning":
    case "error":
      return null;
    default:
      return { type: "tool_call", callId: item.id, name: "codex_" + item.type, input: item };
  }
}

function toolResultOf(item: ThreadItem): EventBody | null {
  switch (item.type) {
    case "mcp_tool_call":
      return { type: "tool_result", callId: item.id, isError: mcpFailed(item), output: item.error?.message ?? toolResultText(item.result?.content) };
    case "web_search":
      return { type: "tool_result", callId: item.id, isError: false, output: item.query };
    case "command_execution":
      return { type: "tool_result", callId: item.id, isError: item.status === "failed" || (item.exit_code ?? 0) !== 0, output: item.aggregated_output };
    case "file_change":
      return { type: "tool_result", callId: item.id, isError: item.status === "failed", output: JSON.stringify(item.changes) };
    case "agent_message":
    case "reasoning":
    case "error":
      return null;
    default:
      return { type: "tool_result", callId: item.id, isError: objectOf(item).status === "failed" || Boolean(objectOf(item).error), output: JSON.stringify(item) };
  }
}

function mcpFailed(item: McpToolCallItem): boolean {
  const result = item.result as (McpToolCallItem["result"] & { isError?: boolean }) | undefined;

  return item.status === "failed" || Boolean(item.error) || result?.isError === true;
}
