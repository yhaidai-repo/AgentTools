// An existing chat in the agent app that "Chat with <agent>" can open again.
export interface ChatConversation {
  id: string;
  title: string;
  folder: string;
  updatedAt: string;
  isRelated: boolean;
}
