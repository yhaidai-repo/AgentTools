// First import: @powerloom/agents patches dns.lookup, and imports run in order, so no client is created before it.
import { BrowserClient } from "@powerloom/browser";
import { AGENT_DEFAULTS, AgentDepsFactory, GLOBAL_DEFAULTS, closeOrphanedChatBrowser, createAzureUserLogin, depsEnvFromProcess, devHubsOfVaults, requireEnv, stopOrphanedChatStack } from "@powerloom/agents";
import { createPowerLoomClient, createPowerLoomPort } from "@powerloom/client";
import { captureConsoleErrors, isWritableSkillFolder, readEffectiveOperations, readVaults, skillFoldersOf, type HostFolder } from "@powerloom/core";
import { createDb } from "@powerloom/db";
import { startServiceMetrics } from "@powerloom/metrics";
import { RuntimeRegistry } from "@agenttools/runtime";
import { skillCatalogOf } from "@agenttools/runtime/skills";
import { ChatSessions } from "./ChatSessions";
import { McpHttpServer } from "./McpHttpServer";

// A session nobody called for the idle minutes (Settings → Agents; MCP_IDLE_MINUTES is the default) is closed; the chat
// opens a new one with its next call. The minutes are read at every sweep, so a change counts within a minute.
const SWEEP_MS = 60_000;

const port = Number(process.env.MCP_PORT ?? "3110");
const token = requireEnv("MCP_TOKEN");
const { db, pool } = createDb(requireEnv("DATABASE_URL"));

// Warnings and errors also go to the error log, which chats read (logs_read) without Grafana.
captureConsoleErrors(db, "mcp");
// The Azure MCP server's `az` shim asks this host for tokens; no agent runtime: the chat brings its own model.
const env = depsEnvFromProcess(`http://127.0.0.1:${port}`);
const azureLogin = createAzureUserLogin(db);
// One Azure MCP server per vault, kept for all sessions: a session no longer starts its own (about a minute) before it can initialize.
const deps = await AgentDepsFactory.create(db, pool, env, { azureLogin, runtimes: new RuntimeRegistry(), shareAzureServers: true });

await deps.ensureStores(AGENT_DEFAULTS, GLOBAL_DEFAULTS);
await stopOrphanedChatStacks();

const sessions = new ChatSessions({
  db,
  deps,
  powerloom: createPowerLoomPort(createPowerLoomClient(env.powerloomUrl)),
  backlogMount: env.backlogMount,
  agents: deps.config,
  usage: deps.usageStore,
  hostFolders: hostFolders(),
  pageBases: { web: process.env.WEB_URL ?? "", flow: process.env.FLOW_URL ?? "" },
  // PowerLoom's own skills folder is the first one (SKILL_FOLDERS); the commands also edit the user's folders.
  skills: skillCatalogOf(() => skillFoldersOf(db, env.skillFolders, env.userSkillsRoot), (folder) => isWritableSkillFolder(folder, env.skillFolders[0] ?? null, env.userSkillsRoot)),
});
const server = new McpHttpServer({ token, sessions, azureLogin, azureTokenSecret: env.azureTokenSecret, vaultsRoot: env.vaultsRoot, vaults: async () => (await readVaults(db)).map((vault) => vault.name) });
deps.warmUpAzure((await readVaults(db)).map((vault) => vault.name));
const sweep = setInterval(() => void closeIdleSessions().catch(error => console.error("MCP session sweep failed:", error)), SWEEP_MS);

server.listen(port);
console.log(`powerloom-mcp listening on :${port}`);
// The calls in progress show a call that never ends (KI-038).
const metrics = startServiceMetrics("mcp", { inProgress: "requests" });

process.once("SIGTERM", stop);
process.once("SIGINT", stop);

async function closeIdleSessions(): Promise<void> {
  const { mcpIdleMinutes } = await readEffectiveOperations(db);

  await sessions.closeIdle(mcpIdleMinutes * 60_000);
}

// The vaults root and the repos folder as the PC names them (compose passes VAULTS_ROOT and REPOS_ROOT), where this
// container mounts them; a root that isn't set is left out, so its files can't be attached.
function hostFolders(): HostFolder[] {
  const folders = [
    { hostRoot: process.env.VAULTS_HOST_ROOT ?? "", mount: env.vaultsRoot },
    { hostRoot: process.env.REPOS_HOST_ROOT ?? "", mount: process.env.REPOS_MOUNT ?? "/repos" },
  ];

  return folders.filter((folder) => folder.hostRoot.trim().length > 0);
}

// No session survives a restart, so a browser case a chat left behind is orphaned in the browser service, and a stack
// on every DevHub a vault points at (the agent-runner does the same for runs).
async function stopOrphanedChatStacks(): Promise<void> {
  if (env.browser) {
    logNote(await closeOrphanedChatBrowser(new BrowserClient(env.browser.url, env.browser.token)));
  }

  for (const client of await devHubsOfVaults(db)) {
    logNote(await stopOrphanedChatStack(client));
  }
}

function logNote(note: string | null): void {
  if (note) {
    console.log(note);
  }
}

async function stop(): Promise<void> {
  clearInterval(sweep);
  await sessions.closeAll();
  await deps.closeSharedAzure();
  await server.close();
  await pool.end();
  await metrics?.stop();
  process.exit(0);
}
