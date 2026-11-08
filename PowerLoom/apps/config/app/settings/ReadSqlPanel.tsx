import type { SqlConnectionRow } from "@/models/SqlConnectionRow";
import { addSqlConnectionAction, removeSqlConnectionAction, saveReadSqlAction, setSqlConnectionEnabledAction, testSavedSqlConnectionAction, testSqlConnectionAction } from "./actions";
import { SqlConnectionsCard } from "./SqlConnectionsCard";

const READ_SQL_ACTIONS = {
  saveSwitch: saveReadSqlAction,
  add: addSqlConnectionAction,
  test: testSqlConnectionAction,
  testSaved: testSavedSqlConnectionAction,
  setEnabled: setSqlConnectionEnabledAction,
  remove: removeSqlConnectionAction,
};

// Read SQL (user decision 2026-10-12): the vault's switch and its SQL Server connections, one row each. An agent reads
// them only with its own Read SQL switch on (its Config page).
export function ReadSqlPanel({ enabled, connections }: { enabled: boolean; connections: SqlConnectionRow[] }) {
  return (
    <SqlConnectionsCard
      title="Read SQL"
      description="Read-only queries on these SQL Server databases, by agents with their own Read SQL switch on."
      enabled={enabled}
      connections={connections}
      actions={READ_SQL_ACTIONS}
      hint="a local server is host.docker.internal; a self-signed dev server needs TrustServerCertificate=True"
      placeholder="Server=host.docker.internal,1433;Database=App;User ID=reader;Password=…"
      namePlaceholder="app-local"
    />
  );
}
