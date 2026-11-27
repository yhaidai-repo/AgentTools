"use server";

import { chatConversations } from "@powerloom/client";
import { openChatAction, type ChatDestination, type ChatTarget } from "@powerloom/core";
import { continueResultOf, type ChatChoicesResult, type ContinueResult } from "@powerloom/ui";
import { revalidatePath } from "next/cache";
import { runFlowAction } from "@/lib/actionContext";
import { powerloom } from "@/lib/powerloom";

// "Configure with <agent>" in the Vaults dialog and "Continue with <agent>" on a task's page: the command prepares what
// the chat reads, then the browser opens the link in the agent app.
export async function openChatServerAction(target: ChatTarget, destination?: ChatDestination): Promise<ContinueResult> {
  const opened = await runFlowAction(openChatAction, { target, destination });

  revalidatePath("/", "layout");

  return continueResultOf(opened);
}

// The existing chats a task can continue in, for the button's "Existing chat…".
export async function chatConversationsAction(target: ChatTarget, search: string): Promise<ChatChoicesResult> {
  return chatConversations(powerloom, target, search);
}
