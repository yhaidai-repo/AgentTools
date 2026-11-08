import type { SqlConnectionRow } from "@/models/SqlConnectionRow";
import { addLocalSqlConnectionAction, removeLocalSqlConnectionAction, saveLocalSqlAction, setLocalSqlConnectionEnabledAction, testLocalSqlConnectionAction, testSavedLocalSqlConnectionAction } from "./localSqlActions";
import { SqlConnectionsCard } from "./SqlConnectionsCard";

const LOCAL_SQL_ACTIONS = {
  saveSwitch: saveLocalSqlAction,
  add: addLocalSqlConnectionAction,
  test: testLocalSqlConnectionAction,
  testSaved: testSavedLocalSqlConnectionAction,
  setEnabled: setLocalSqlConnectionEnabledAction,
  remove: removeLocalSqlConnectionAction,
};

// Local SQL (user decision 2026-11-06): SQL Server databases on this PC that agents may change, apart from Read SQL's
// connections. A server that is not on this PC is refused when saved and again on every write. An agent writes only
// with its own Local SQL switch on (its Config page). The server memory under the connections is the one setting that is
// not per vault (user decision 2026-11-08: one card, tagged "all vaults", with its own Save).
export function LocalSqlPanel({ enabled, connections, memory }: { enabled: boolean; connections: SqlConnectionRow[]; memory: React.ReactNode }) {
  return (
    <SqlConnectionsCard
      title="Local SQL"
      description="Scripts that change these SQL Server databases (one transaction, with a dry run), by agents with their own Local SQL switch on. Only a server on this PC is accepted."
      enabled={enabled}
      connections={connections}
      actions={LOCAL_SQL_ACTIONS}
      hint="the server must be localhost, 127.0.0.1 or ::1 (or a container PowerLoom started); a remote server is refused, use Read SQL for it"
      placeholder="Server=localhost,1433;Database=App_Local;User ID=sa;Password=…;TrustServerCertificate=True"
      namePlaceholder="app-sandbox"
    >
      {memory}
    </SqlConnectionsCard>
  );
}
