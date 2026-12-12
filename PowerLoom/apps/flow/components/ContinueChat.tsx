import { chatLauncherState } from "@powerloom/client";
import type { ChatTarget } from "@powerloom/core";
import { ContinueChat as SharedContinueChat } from "@powerloom/ui/server";
import { chatConversationsAction, openChatServerAction } from "@/app/chat/actions";
import { powerloom } from "@/lib/powerloom";

// "Continue with <agent>" as in Management (user decision 2026-11-09): the shared button with Flow's chat actions.
export function ContinueChat({ target }: { target: ChatTarget }) {
  return <SharedContinueChat target={target} loadLauncher={() => chatLauncherState(powerloom)} openChat={openChatServerAction} listChats={chatConversationsAction} />;
}
