import type { ChatTarget } from "@powerloom/core";
import { ContinueChat as SharedContinueChat } from "@powerloom/ui/server";
import { chatConversationsAction, openChatServerAction } from "@/app/chat/actions";
import { chatLauncher } from "@/lib/chatLauncher";

// Management's "Continue with <agent>": the shared button with the web's launcher and chat actions.
export function ContinueChat({ target, verb }: { target: ChatTarget; verb?: string }) {
  return <SharedContinueChat target={target} verb={verb} loadLauncher={chatLauncher} openChat={openChatServerAction} listChats={chatConversationsAction} />;
}
