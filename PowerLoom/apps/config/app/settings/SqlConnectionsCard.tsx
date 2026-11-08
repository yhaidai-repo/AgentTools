import type { SqlConnectionActions } from "@/models/SqlConnectionActions";
import type { SqlConnectionRow } from "@/models/SqlConnectionRow";
import { AddSqlConnectionForm } from "./AddSqlConnectionForm";
import { SqlConnectionRowForm } from "./SqlConnectionRowForm";
import { SqlSwitchForm } from "./SqlSwitchForm";

interface SqlConnectionsCardProps {
  title: string;
  description: string;
  enabled: boolean;
  connections: SqlConnectionRow[];
  actions: SqlConnectionActions;
  hint: string;
  placeholder: string;
  namePlaceholder: string;
}

// A card of SQL Server connections, Read SQL's or Local SQL's: the switch, one row per connection, and the form to add one.
export function SqlConnectionsCard({ title, description, enabled, connections, actions, hint, placeholder, namePlaceholder }: SqlConnectionsCardProps) {
  return (
    <section className="panel settings-card">
      <SqlSwitchForm title={title} description={description} enabled={enabled} actions={actions} />
      <div className="settings-body">
        {connections.length === 0 ? <p className="hint">No connections yet.</p> : connections.map((row) => <SqlConnectionRowForm key={row.name} connection={row} actions={actions} />)}
        <AddSqlConnectionForm actions={actions} hint={hint} placeholder={placeholder} namePlaceholder={namePlaceholder} />
      </div>
    </section>
  );
}
