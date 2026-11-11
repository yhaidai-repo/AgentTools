import type { ProviderLimit } from "./ProviderLimit";

export interface AgentsGlobal {
  /** Kill switch: no new runs while true. */
  paused: boolean;
  /** Set after a provider rate limit; no new runs before this ISO time. */
  pausedUntil: string | null;
  /** Providers whose usage limit is reached, by provider id: only their agents wait; the others keep running. */
  providerLimits?: Record<string, ProviderLimit>;
  /** Cap for all agents together, per UTC day. */
  dailyBudgetUsd: number;
  /** The shared framework every `{{framework}}` prompt pulls in, as edited in Settings; empty = the file shipped with the code. */
  framework?: string;
  /** The stored framework's version; every edit is a new one. 0 while the file applies. */
  frameworkVersion?: number;
  /** Hash of the framework file the code shipped when it was last applied; a different one replaces an edited framework. */
  shippedFramework?: string;
  /** When a start last put the shipped framework over an edited one (ISO time), for Settings. */
  frameworkReplacedAt?: string;
}
