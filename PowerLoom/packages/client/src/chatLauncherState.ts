import type { ChatLauncherState } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";

// One answer for every chat button: checking changes nothing and the chat has no per-target checks.
export async function chatLauncherState(powerloom: PowerLoomClient): Promise<ChatLauncherState> {
  const { data } = await powerloom.GET("/api/chats/launcher");

  return { label: data?.label ?? "agent", problem: data ? data.problem ?? null : "PowerLoom isn't reachable.", setUpVaults: data?.setUpVaults ?? [], outdatedVaults: data?.outdatedVaults ?? [] };
}
