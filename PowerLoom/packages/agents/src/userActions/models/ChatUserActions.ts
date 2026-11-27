import type { UserAction } from "@powerloom/core";

/** The vault's user actions as a chat session opens. */
export interface ChatUserActions {
  /** What is loaded when the session opens. */
  loaded: UserAction[];
  /** What the load gives once done, for a session that opened before that; null when nothing is still building. */
  whenBuilt: Promise<UserAction[]> | null;
}
