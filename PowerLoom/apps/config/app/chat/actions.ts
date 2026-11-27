"use server";

import { openChatAction, type ChatDestination, type ChatTarget } from "@powerloom/core";
import { continueResultOf, type ContinueResult } from "@powerloom/ui";
import { runConfigAction } from "@/lib/actionContext";

// "Configure with <agent>" in the Vaults dialog: the command prepares what the chat reads, then the browser opens the link
// in the agent app.
export async function openChatServerAction(target: ChatTarget, destination?: ChatDestination): Promise<ContinueResult> {
  return continueResultOf(await runConfigAction(openChatAction, { target, destination }));
}
