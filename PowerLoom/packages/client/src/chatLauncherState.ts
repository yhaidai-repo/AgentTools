import type { ChatLauncherState } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";

export const UNREACHABLE_PROBLEM = "PowerLoom isn't reachable.";

// One answer for every chat button: checking changes nothing and the chat has no per-target checks.
export async function chatLauncherState(powerloom: PowerLoomClient): Promise<ChatLauncherState> {
  const { data } = await powerloom.GET("/api/chats/launcher");

  return { label: data?.label ?? "agent", problem: data ? data.problem ?? null : UNREACHABLE_PROBLEM, setUpVaults: data?.setUpVaults ?? [], outdatedVaults: data?.outdatedVaults ?? [] };
}
