import type { AgentDefinition } from "@agenttools/config";
import { createLocalSqlTools } from "./localSqlTools";
import type { AgentDeps } from "./models/AgentDeps";
import type { OutsideAccessContext } from "./models/OutsideAccessContext";
import { createSqlLocalTools } from "./sqlLocal/sqlLocalTools";
import { SQL_LOCAL_ADMIN_INTEGRATION } from "./sqlLocal/sqlLocalIntegration";
import { createSqlSnapshotTools } from "./sqlSnapshot/sqlSnapshotTools";
import { createSqlTools, isGranted, LOCAL_SQL_INTEGRATION, READ_SQL_INTEGRATION } from "./sqlTools";
import type { ToolGroup } from "./toolset/models/ToolGroup";
import { grantSource } from "./toolset/toolSources";

// The SQL tools as the Tools tab names what gave them: the readers (sql_databases, sql_query, sql_describe) come from
// Read SQL, or from Local SQL for an agent that has only that grant; sql_execute always from Local SQL; the provision,
// backup and journal tools (sql_local_*) and the snapshot tools (sql_snapshot_*), both of the one grant Local SQL (provision and
// back up).
export function sqlGroups(deps: AgentDeps, agent: AgentDefinition, access: OutsideAccessContext): ToolGroup[] {
  const readerGrant = isGranted(agent, READ_SQL_INTEGRATION) ? READ_SQL_INTEGRATION : LOCAL_SQL_INTEGRATION;
  const adminTools = [...createSqlLocalTools(deps, agent, access), ...createSqlSnapshotTools(deps, agent, access)];
  const admin = adminTools.length > 0 ? [{ source: grantSource(agent, SQL_LOCAL_ADMIN_INTEGRATION), tools: adminTools }] : [];

  return [
    { source: grantSource(agent, readerGrant), tools: createSqlTools(deps, agent, access) },
    { source: grantSource(agent, LOCAL_SQL_INTEGRATION), tools: createLocalSqlTools(deps, agent, access) },
    ...admin,
  ];
}
