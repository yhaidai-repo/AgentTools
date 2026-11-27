import type { UserAction } from "@powerloom/core";
import type { ChatTools } from "./ChatTools";

/** The tools a chat session opens with, and the way to give it the user actions that load later. */
export interface ChatToolset extends ChatTools {
  /** The tools of the granted ones the session doesn't have yet. */
  addUserActions: (actions: UserAction[]) => ChatTools;
}
