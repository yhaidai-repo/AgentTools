import type { AgentDefinition } from "@agenttools/config";
import type { ChatHost } from "../models/ChatHost";

/** A chat host whose sessions read the agent from `config` and write to nothing, with the given deps and database parts on top. */
export function chatHost(config: () => Promise<AgentDefinition | undefined>, moreDeps: Record<string, unknown> = {}, moreDb: Record<string, unknown> = {}): ChatHost {
  const log = { record: async () => {} };
  const deps = {
    db: {}, docsRoot: "/unused", docsExclude: [], docUsageLog: null,
    accessLog: log, outside: { log }, sql: null, confluence: { client: null, site: null, problem: null }, azure: null, devHub: null, ado: null,
    config: { get: config },
    ...moreDeps,
  };

  return {
    db: { execute: async () => undefined, insert: () => ({ values: () => ({ onConflictDoUpdate: async () => {} }) }), ...moreDb },
    deps: { forVault: async () => deps, closeAzure: async () => {} },
    pageBases: { web: "http://web.test", flow: "http://flow.test" },
  } as unknown as ChatHost;
}
