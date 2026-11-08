import type { components } from "@powerloom/client";
import { powerloom } from "@/lib/powerloom";

export type ProviderStatus = components["schemas"]["ProviderStatus"];
export type ChatApps = components["schemas"]["ChatApps"];
export type CodexLoginStart = components["schemas"]["CodexLoginStart"];
export type CodexLoginStatus = components["schemas"]["CodexLoginStatus"];

// Settings → AI providers (one for the whole PowerLoom): whether each provider is connected; null while PowerLoom isn't
// reachable.
export async function loadAiProviders(): Promise<ProviderStatus[] | null> {
  const { data } = await powerloom.GET("/api/ai-providers");

  return data ?? null;
}

export async function loadChatApps(): Promise<ChatApps | null> {
  const { data } = await powerloom.GET("/api/chats/apps");

  return data ?? null;
}
