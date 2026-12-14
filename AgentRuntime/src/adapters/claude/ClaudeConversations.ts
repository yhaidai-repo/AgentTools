import type { SessionMessage } from "@anthropic-ai/claude-agent-sdk";
import type { ConversationStore } from "../../models/ConversationStore";
import type { PastToolCall } from "../../models/PastToolCall";
import { loadClaudeSdk } from "./loadClaudeSdk";
import type { SdkToolResult } from "./models/SdkToolResult";
import type { SdkToolUse } from "./models/SdkToolUse";
import { toolResultText } from "./MessageMapper";
import { toNeutralToolName } from "./toSdkTools";

// The SDK's session transcripts under CLAUDE_CONFIG_DIR (the agent-runner puts it on a volume, so they outlive a restart).
// The CLI files a transcript under the folder the run ran in (a worktree for a run with a workspace), not under the runner's own
// folder, and the ids are random UUIDs: the lookups name no folder, so they search every project folder.
export class ClaudeConversations implements ConversationStore {
  async exists(id: string): Promise<boolean> {
    const { getSessionInfo } = await loadClaudeSdk();

    return (await getSessionInfo(id)) !== undefined;
  }

  async toolCalls(id: string): Promise<PastToolCall[]> {
    const { getSessionMessages } = await loadClaudeSdk();
    const messages = await getSessionMessages(id);
    const mainMessages = messages.filter((message) => message.parent_tool_use_id === null);
    const results = toolResults(mainMessages);

    return toolUses(mainMessages).flatMap((use) => {
      const result = results.get(use.id);

      return result ? [{ callId: use.id, name: toNeutralToolName(use.name), input: use.input, ...result }] : [];
    });
  }

  async remove(id: string): Promise<void> {
    const { deleteSession } = await loadClaudeSdk();

    await deleteSession(id);
  }
}

function toolUses(messages: SessionMessage[]): SdkToolUse[] {
  return messages.filter((message) => message.type === "assistant").flatMap((message) => contentBlocks(message)).filter(isToolUse);
}

// Tool use id → its result; a call without a result (the process stopped during it) is missing.
function toolResults(messages: SessionMessage[]): Map<string, SdkToolResult> {
  const results = messages.filter((message) => message.type === "user").flatMap((message) => contentBlocks(message)).filter(isToolResult);

  return new Map(results.map((block) => [block.tool_use_id, { isError: block.is_error ?? false, output: toolResultText(block.content) }]));
}

function contentBlocks(message: SessionMessage): Record<string, unknown>[] {
  const content = (message.message as { content?: unknown } | null)?.content;

  return Array.isArray(content) ? content : [];
}

function isToolUse(block: Record<string, unknown>): block is Record<string, unknown> & SdkToolUse {
  return block.type === "tool_use" && typeof block.id === "string" && typeof block.name === "string";
}

function isToolResult(block: Record<string, unknown>): block is Record<string, unknown> & { tool_use_id: string; is_error?: boolean; content?: unknown } {
  return block.type === "tool_result" && typeof block.tool_use_id === "string";
}
