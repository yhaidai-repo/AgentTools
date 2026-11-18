import type { SqlConnectionRow } from "@/models/SqlConnectionRow";
import { addLocalMongoConnectionAction, removeLocalMongoConnectionAction, saveLocalMongoAction, setLocalMongoConnectionEnabledAction } from "./localMongoActions";
import { SqlConnectionsCard } from "./SqlConnectionsCard";

const LOCAL_MONGO_ACTIONS = {
  saveSwitch: saveLocalMongoAction,
  add: addLocalMongoConnectionAction,
  setEnabled: setLocalMongoConnectionEnabledAction,
  remove: removeLocalMongoConnectionAction,
};

// Local Mongo (user decision 2026-11-18): MongoDB servers on this PC that agents may use, apart from Read Azure's Mongo
// accounts. A server that is not on this PC is refused when saved and again on every use. An agent uses them only with its
// own Local Mongo switch on (its Config page). A connection left without a string is a new server PowerLoom starts.
export function LocalMongoPanel({ enabled, connections }: { enabled: boolean; connections: SqlConnectionRow[] }) {
  return (
    <SqlConnectionsCard
      title="Local Mongo"
      description="MongoDB servers on this PC (a one-node replica set), read by agents with their own Local Mongo switch on. Only a server on this PC is accepted."
      enabled={enabled}
      connections={connections}
      actions={LOCAL_MONGO_ACTIONS}
      hint="leave it empty to start a new server on this PC; the server must be localhost, 127.0.0.1 or ::1 (or a container PowerLoom started)"
      placeholder="mongodb://user:password@localhost:27017/app"
      namePlaceholder="app-scratch"
      isLocalMongo
    />
  );
}
