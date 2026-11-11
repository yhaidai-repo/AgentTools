import { withProviderLimit, type AgentsGlobal, type ProviderLimit } from "@agenttools/config";
import type { AgentDeps } from "../models/AgentDeps";

// A drizzle stand-in for tests: reads answer `rows`, every written value is logged, a transaction runs on itself.
export function fakeDb(rows: unknown[] = [{ status: "in-progress" }]) {
  const written: { op: "set" | "insert"; values: Record<string, unknown> }[] = [];
  const chain = (): Record<string, unknown> => {
    const link: Record<string, unknown> = {
      from: () => link,
      where: () => link,
      orderBy: () => link,
      limit: () => link,
      set: (values: Record<string, unknown>) => { written.push({ op: "set", values }); return link; },
      values: (values: Record<string, unknown>) => { written.push({ op: "insert", values }); return link; },
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(rows).then(resolve, reject),
    };

    return link;
  };
  const db: Record<string, unknown> = { select: chain, update: chain, insert: chain, transaction: async (run: (tx: unknown) => unknown) => run(db) };

  return { db, written };
}

// A config store holding one global settings object, kept as the code saves it.
export function fakeConfig(global: AgentsGlobal = { paused: false, pausedUntil: null, dailyBudgetUsd: 10 }) {
  const saved = { global };

  const config = {
    getGlobal: async () => saved.global,
    saveGlobal: async (next: AgentsGlobal) => { saved.global = next; },
    holdProvider: async (provider: string, limit: ProviderLimit) => { saved.global = withProviderLimit(saved.global, provider, limit); },
    clearProviderLimits: async (provider?: string) => { saved.global = { ...saved.global, providerLimits: provider === undefined ? {} : Object.fromEntries(Object.entries(saved.global.providerLimits ?? {}).filter(([held]) => held !== provider)) }; },
  };

  return { saved, config };
}

export function depsOf(parts: Record<string, unknown>): AgentDeps {
  return parts as unknown as AgentDeps;
}
