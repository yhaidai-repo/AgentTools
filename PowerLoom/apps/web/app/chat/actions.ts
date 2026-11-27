"use server";

import { openChatAction, type ChatTarget, type ChatDestination } from "@powerloom/core";
import { chatConversations } from "@powerloom/client";
import { continueResultOf, type ChatChoicesResult, type ContinueResult } from "@powerloom/ui";
import { powerloom } from "@/lib/powerloom";
import { revalidatePath } from "next/cache";
import { runWebAction } from "@/lib/actionContext";

// "Continue with <agent>" on a PBI, an item or a review: the command prepares what the chat reads, then the browser opens
// the link in the agent app.
export async function openChatServerAction(target: ChatTarget, destination?: ChatDestination): Promise<ContinueResult> {
  const opened = await runWebAction(openChatAction, { target, destination });

  revalidatePath("/", "layout");

  return continueResultOf(opened);
}

export async function chatConversationsAction(target: ChatTarget, search: string): Promise<ChatChoicesResult> {
  return chatConversations(powerloom, target, search);
}
