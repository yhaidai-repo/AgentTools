import type { ChatLauncherState, ChatTarget } from "@powerloom/core";
import type { ListChats } from "./ListChats";
import type { OpenChat } from "./OpenChat";

export interface ContinueChatProps {
  target: ChatTarget;
  /** "Continue" (default) or e.g. "Configure": the button reads "<verb> with <agent>". */
  verb?: string;
  /** Reads the agent app's label and why no chat can open; each app asks its own PowerLoom client. */
  loadLauncher: () => Promise<ChatLauncherState>;
  /** The app's server actions that start a chat and list the existing ones. */
  openChat: OpenChat;
  listChats: ListChats;
}
