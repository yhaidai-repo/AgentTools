import type { ChatConversation } from "./ChatConversation";

// The existing chats a target can continue in, and the agent app that holds them.
export interface ChatChoices {
  launcher: string;
  label: string;
  conversations: ChatConversation[];
}
