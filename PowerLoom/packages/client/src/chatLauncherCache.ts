import type { ChatLauncherState } from "@powerloom/core";
import { chatLauncherState, UNREACHABLE_PROBLEM } from "./chatLauncherState";
import type { PowerLoomClient } from "./createPowerLoomClient";

export const CHAT_LAUNCHER_CACHE_MS = 60_000;

let cached: { state: ChatLauncherState; expiresAt: number } | null = null;

export async function cachedChatLauncherState(powerloom: PowerLoomClient, now: () => number = Date.now): Promise<ChatLauncherState> {
  if (cached && cached.expiresAt > now()) {
    return cached.state;
  }

  const state = await chatLauncherState(powerloom);
  cached = state.problem === UNREACHABLE_PROBLEM ? null : { state, expiresAt: now() + CHAT_LAUNCHER_CACHE_MS };

  return state;
}

export function clearChatLauncherCache(): void {
  cached = null;
}
