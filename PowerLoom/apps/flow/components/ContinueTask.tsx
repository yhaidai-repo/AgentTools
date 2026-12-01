import { chatLauncherState } from "@powerloom/client";
import { canContinueInChat, type ItemPage } from "@powerloom/core";
import { ContinueChat } from "@powerloom/ui/server";
import { chatConversationsAction, openChatServerAction } from "@/app/chat/actions";
import { powerloom } from "@/lib/powerloom";

// "Continue with <agent>" on a task's page, as in Management (user decision 2026-11-09): the shared button with Flow's
// chat actions.
export function ContinueTask({ item }: { item: ItemPage["detail"]["item"] }) {
  if (!canContinueInChat(item)) {
    return null;
  }

  return <ContinueChat target={{ kind: "item", itemId: item.id }} loadLauncher={() => chatLauncherState(powerloom)} openChat={openChatServerAction} listChats={chatConversationsAction} />;
}
