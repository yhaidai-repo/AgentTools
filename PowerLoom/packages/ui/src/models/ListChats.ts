import type { ChatTarget } from "@powerloom/core";
import type { ChatChoicesResult } from "./ChatChoicesResult";

// An app's server action that lists the existing chats of a target matching `search`.
export type ListChats = (target: ChatTarget, search: string) => Promise<ChatChoicesResult>;
