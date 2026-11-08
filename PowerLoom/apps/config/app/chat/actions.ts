"use server";

import { openChatCommand, type ChatDestination, type ChatTarget } from "@powerloom/core";
import { continueResultOf, type ContinueResult } from "@powerloom/ui";
import { runConfigCommand } from "@/lib/commandContext";

// "Configure with <agent>" in the Vaults dialog: the command prepares what the chat reads, then the browser opens the link
// in the agent app.
export async function openChatAction(target: ChatTarget, destination?: ChatDestination): Promise<ContinueResult> {
  return continueResultOf(await runConfigCommand(openChatCommand, { target, destination }));
}
