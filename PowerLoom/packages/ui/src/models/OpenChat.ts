import type { ChatDestination, ChatTarget } from "@powerloom/core";
import type { ContinueResult } from "./ContinueResult";

// An app's server action that prepares a chat and answers with the link to open it (each app runs the command in its own context).
export type OpenChat = (target: ChatTarget, destination?: ChatDestination) => Promise<ContinueResult>;
