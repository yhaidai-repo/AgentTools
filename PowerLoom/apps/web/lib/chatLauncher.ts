import { cachedChatLauncherState } from "@powerloom/client";
import type { ChatLauncherState } from "@powerloom/core";
import { powerloom } from "@/lib/powerloom";

export function chatLauncher(): Promise<ChatLauncherState> {
  return cachedChatLauncherState(powerloom);
}
