import type { AgentsGlobal } from "./models/AgentsGlobal";
import type { ProviderLimit } from "./models/ProviderLimit";

// The names of the accounts the providers' subscriptions belong to, and of their APIs when an API key is used instead.
const ACCOUNTS: Record<string, string> = { "openai-codex": "ChatGPT", anthropic: "Claude" };
const APIS: Record<string, string> = { "openai-codex": "OpenAI", anthropic: "Anthropic" };

// What a person calls the provider's account: "ChatGPT subscription", "Anthropic API"; a provider without a name is shown by its id.
export function providerAccountName(provider: string, viaApiKey = false): string {
  return viaApiKey ? `${APIS[provider] ?? provider} API` : `${ACCOUNTS[provider] ?? provider} subscription`;
}

// The limit that holds this provider's agents now, if any.
export function providerLimitOf(global: AgentsGlobal, provider: string, now = new Date()): ProviderLimit | null {
  const limit = global.providerLimits?.[provider];

  return limit && new Date(limit.until) > now ? limit : null;
}

// Every limit that still holds a provider, by provider id.
export function activeProviderLimits(global: AgentsGlobal, now = new Date()): Record<string, ProviderLimit> {
  return Object.fromEntries(Object.entries(global.providerLimits ?? {}).filter(([, limit]) => new Date(limit.until) > now));
}

// The global settings with the provider held until `limit.until`: a limit that lasts longer is kept (a shorter one never
// shortens a hold), and limits that have ended are dropped on the way.
export function withProviderLimit(global: AgentsGlobal, provider: string, limit: ProviderLimit, now = new Date()): AgentsGlobal {
  const running = activeProviderLimits(global, now);
  const longer = running[provider] && new Date(running[provider].until) >= new Date(limit.until) ? running[provider] : limit;

  return { ...global, providerLimits: { ...running, [provider]: longer } };
}
