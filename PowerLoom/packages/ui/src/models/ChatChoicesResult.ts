import type { ChatChoices } from "./ChatChoices";

// The existing chats, or why they couldn't be listed.
export interface ChatChoicesResult {
  data?: ChatChoices;
  error?: string;
}
