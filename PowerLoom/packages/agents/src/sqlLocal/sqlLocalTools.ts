import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { readEffectiveOperations, readLocalSqlSettings } from "@powerloom/core";
import type { AgentDeps } from "../models/AgentDeps";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import { isGranted } from "../sqlTools";
import { backupTool, resetTool, restoreTool } from "./backupTools";
import { claimTool, releaseTool } from "./claimTools";
import { journalTool } from "./journalTool";
import { listTool } from "./listTool";
import { loadTool } from "./loadTool";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import type { SqlLocalOptions } from "./models/SqlLocalOptions";
import { provisionTool } from "./provisionTool";
import { publishTool } from "./publishTool";
import { removeTool } from "./removeTool";
import { SQL_LOCAL_ADMIN_INTEGRATION } from "./sqlLocalIntegration";
import { ACTIVITY_WINDOW_MINUTES } from "./sqlLocalConstants";
import { statusTool } from "./statusTool";

// The tools that provision, back up and journal the local SQL Servers (grant Local SQL (provision, back up and snapshots)): for an
// agent with the integration switched on while the host has a sandbox service, which runs the containers. They do not
// wait for a Local SQL connection (the first server is provisioned before there is one); each call checks the vault's
// Local SQL switch. Every call goes to the data access log, like sql_execute's.
export function createSqlLocalTools(deps: AgentDeps, agent: AgentDefinition, context: OutsideAccessContext, options: Partial<SqlLocalOptions> = {}): ToolDefinition<any>[] {
  if (!isGranted(agent, SQL_LOCAL_ADMIN_INTEGRATION) || !deps.sandbox) {
    return [];
  }

  const env: SqlLocalEnvironment = { deps, access: deps.sandbox, context, options: optionsOf(deps, context, options) };

  return [provisionTool(env), publishTool(env), listTool(env), loadTool(env), backupTool(env), restoreTool(env), resetTool(env), removeTool(env), claimTool(env), releaseTool(env), statusTool(env), journalTool(env)];
}

function optionsOf(deps: AgentDeps, context: OutsideAccessContext, options: Partial<SqlLocalOptions>): SqlLocalOptions {
  return {
    fetcher: options.fetcher ?? fetch,
    readLocalSql: options.readLocalSql ?? (() => readLocalSqlSettings(deps.db, context.vault)),
    readMemoryMb: options.readMemoryMb ?? (async () => (await readEffectiveOperations(deps.db)).sqlLocalMemoryMb),
    now: options.now ?? (() => new Date()),
    activityWindowMinutes: options.activityWindowMinutes ?? ACTIVITY_WINDOW_MINUTES,
  };
}
