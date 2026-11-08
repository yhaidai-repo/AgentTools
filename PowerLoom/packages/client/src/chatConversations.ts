import type { ChatTarget } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";
import { problemDetail } from "./powerloomFailure";
import type { components } from "./schema";

// The existing chats a PBI, item or review can continue in, matching `search`; a vault or import chat is always new.
// Shared by Management's and Flow's "Continue with <agent>".
export async function chatConversations(powerloom: PowerLoomClient, target: ChatTarget, search: string): Promise<{ data?: components["schemas"]["ChatConversationChoices"]; error?: string }> {
  if (target.kind === "vault" || target.kind === "import") {
    return { error: "This action starts a new chat." };
  }

  const { data, error, response } = await powerloom.GET("/api/chats/conversations", { params: { query: { kind: target.kind, id: chatTargetId(target), search } } });

  return data ? { data } : { error: problemDetail(error, response) };
}

function chatTargetId(target: Exclude<ChatTarget, { kind: "vault" | "import" }>): string {
  if (target.kind === "pbi") {
    return String(target.adoId);
  }

  return target.kind === "review" ? String(target.prId) : target.itemId;
}
