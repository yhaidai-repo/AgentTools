import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { providerAccountName, type ProviderLimit } from "@agenttools/config";
import { exhaustedUntil, type SubscriptionUsage } from "@agenttools/usage";
import type { SubscriptionWindow } from "@agenttools/runtime";
import type { AgentDeps } from "../models/AgentDeps";

const STORED_STATUS_DAYS = 8;
// Rare: neither the error nor any subscription window says when the limit resets (an API key's rate limit, a runtime that
// can't tell). The provider's agents try again after an hour; resuming the agents ends the hold sooner (user decision
// 2026-11-28: no setting for it).
const UNKNOWN_RESET_WAIT_MS = 60 * 60_000;

// What a held task and the stopped run say, e.g. "ChatGPT subscription limit reached, resets at 2026-11-10 15:00 UTC".
export function limitReason(provider: string, until: Date, viaApiKey = false): string {
  return `${providerAccountName(provider, viaApiKey)} limit reached, resets at ${until.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

// The reason as this host's runs on the provider would meet it: a run on an API key hits the key's limit, not a subscription's.
export async function limitReasonFor(provider: string, until: Date, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  return limitReason(provider, until, await usesApiKey(provider, env));
}

// Whether the provider's runs here are billed to an API key: Claude with ANTHROPIC_API_KEY set; Codex with an API key login.
export async function usesApiKey(provider: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  if (provider === "anthropic") {
    return Boolean(env.ANTHROPIC_API_KEY?.trim());
  }

  return provider === "openai-codex" && env.CODEX_HOME ? isCodexApiKeyLogin(join(env.CODEX_HOME, "auth.json")) : false;
}

async function isCodexApiKeyLogin(authFile: string): Promise<boolean> {
  try {
    const login = JSON.parse(await readFile(authFile, "utf8")) as { auth_mode?: string; OPENAI_API_KEY?: string | null };

    return login.auth_mode === "apikey" || Boolean(login.OPENAI_API_KEY);
  } catch {
    return false;
  }
}

// When a provider's limit ends: the time its error named, else the end of the subscription windows the run found used
// up, else the windows its runtime reports now, else those of the latest stored runs, else an hour from now. A time that
// has passed names nothing.
export async function limitEnd(deps: AgentDeps, provider: string, resetsAt: Date | null, windows: SubscriptionUsage[], now = new Date()): Promise<Date> {
  const named = resetsAt && resetsAt > now ? resetsAt : null;

  return named ?? exhaustedUntil(windows, now) ?? await subscriptionEnd(deps, provider, now) ?? afterUnknownReset(now);
}

async function subscriptionEnd(deps: AgentDeps, provider: string, now: Date): Promise<Date | null> {
  return await runtimeEnd(deps, provider, now) ?? await storedEnd(deps, provider, now);
}

// A best-effort lookup: a runtime that can't tell leaves the next source to answer.
async function runtimeEnd(deps: AgentDeps, provider: string, now: Date): Promise<Date | null> {
  try {
    const report = await deps.runtimes.get(provider).subscriptionUsage();

    return exhaustedUntil(report.windows.map(usageOfWindow), now);
  } catch {
    return null;
  }
}

async function storedEnd(deps: AgentDeps, provider: string, now: Date): Promise<Date | null> {
  try {
    const from = new Date(now.getTime() - STORED_STATUS_DAYS * 86_400_000);

    return exhaustedUntil(await deps.usageStore.latestSubscription(provider, from), now);
  } catch {
    return null;
  }
}

function afterUnknownReset(now: Date): Date {
  return new Date(now.getTime() + UNKNOWN_RESET_WAIT_MS);
}

function usageOfWindow(window: SubscriptionWindow): SubscriptionUsage {
  return { provider: window.provider, window: window.window, label: window.label, startUtilization: window.utilization, endUtilization: window.utilization, resetsAt: window.resetsAt?.toISOString() ?? null };
}

// The provider's agents wait until `until`; the other providers' agents are not held. One atomic write in the store, so a
// pause, budget or framework save beside it is never lost, and a hold that lasts longer is kept.
export async function holdProviderUntil(deps: AgentDeps, provider: string, until: Date): Promise<ProviderLimit> {
  const viaApiKey = await usesApiKey(provider);
  const limit = { until: until.toISOString(), reason: limitReason(provider, until, viaApiKey), account: providerAccountName(provider, viaApiKey) };

  await deps.config.holdProvider(provider, limit);
  console.log(`${provider} held until ${limit.until} (usage limit)`);

  return limit;
}
