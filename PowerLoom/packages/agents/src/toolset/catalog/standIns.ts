import { AGENT_DEFAULTS } from "../../agentDefaults";

// Stand-ins for the services the tool builders read, so every integration builds its tools without a database, a repo
// cache or a provider: the tool catalog (everyTool) and the annotations test build the whole toolset with them.

/** The tools the Azure stand-in's server lists; real names come from Microsoft's server at run time, so the catalog skips these. */
export const STAND_IN_AZURE_TOOLS = ["monitor_query", "cosmos_query"];

/** Any property is another stand-in, so each integration builds its tools. Not awaitable, so `await` on it returns it. */
export function anything(): any {
  return new Proxy(function standIn() {}, {
    get: (_target, key) => (key === "then" ? undefined : valueOf(key)),
    apply: () => anything(),
  });
}

function valueOf(key: string | symbol): unknown {
  if (key === Symbol.toPrimitive) {
    return () => "stand-in";
  }

  return typeof key === "symbol" ? undefined : anything();
}

/** A database whose every query answers with the same rows. */
export function dbAnswering(rows: unknown[]): any {
  return new Proxy(function query() {}, {
    get: (_target, key) => (key === "then" ? (resolve: (rows: unknown[]) => unknown) => resolve(rows) : dbAnswering(rows)),
    apply: () => dbAnswering(rows),
  });
}

function azureOf(): any {
  const resource = (kind: string) => ({ name: `${kind}-one`, kind, target: `${kind}-target`, secret: "", display: kind, enabled: true });
  const tool = (name: string) => ({ name, description: name, inputSchema: { type: "object", properties: {} }, readOnly: true });

  return {
    settings: { enabledKinds: { azureAccess: true, cosmos: true, serviceBus: true, mongo: true }, resources: ["cosmos", "serviceBus", "mongo"].map(resource) },
    server: { tools: () => STAND_IN_AZURE_TOOLS.map(tool), call: anything() },
    serviceBus: anything(),
    mongo: anything(),
  };
}

/** Agent deps with the settings the builders check spelled out, everything else a stand-in. */
export function depsOf(overrides: Record<string, unknown> = {}): any {
  const connection = { name: "pos", server: "sql01", database: "Pos", connectionString: "Server=sql01", enabled: true };
  const known = {
    db: dbAnswering([]),
    config: { get: async () => null },
    docsRoot: "/vaults/work",
    vaultRoot: "/vaults/work-backlog",
    docsVaultName: "work",
    repoCacheRoot: "/cache",
    powerloomUrl: "http://powerloom",
    docsExclude: [],
    skillFolders: async () => [],
    sql: { reader: anything(), connections: [connection] },
    azure: azureOf(),
    captureRules: { guidance: ["One fact per bullet"], draft: { namePattern: "^[a-z-]+$", notePathPattern: "^draft/", maxLines: 40 } },
    localSql: { reader: anything(), writer: anything(), connections: [connection] },
    localMongo: { reader: anything(), writer: anything(), seeder: anything(), gate: anything(), connections: [{ name: "scratch", server: "localhost:27018", database: "app", connectionString: "mongodb://localhost:27018", enabled: true }] },
    ...overrides,
  };

  return new Proxy(known, { get: (target, key) => (key in target ? (target as any)[key] : valueOf(key)) });
}

/** Deps whose database knows one enabled repo and whose repo cache hands it out, so openRepos builds the repo tools. */
export function repoDepsOf(): any {
  const catalogRow = { id: "repo-1", vault: "demo", name: "Repo", remoteUrl: "https://example.com/Repo.git", defaultBranch: "main", excluded: false };
  const repoCache = { root: "/cache", refs: anything(), acquire: async () => ({ Repo: "abc1234" }), release: () => {} };

  return depsOf({ db: dbAnswering([catalogRow]), repoCache });
}

/** The agents' global settings a run's daily guard reads: the shared daily budget. */
export function globalOf(): any {
  return { dailyBudgetUsd: 100 };
}

/** Every integration key any default agent knows, switched on. */
export function integrationKeys(): string[] {
  return AGENT_DEFAULTS.flatMap((other) => [...Object.keys(other.capabilities.integrations ?? {}), ...(other.integrationSpecs ?? []).map((spec) => spec.key)]);
}
