import type { LocalMongoConnectionSettings } from "@powerloom/core";
import type { LocalMongoHostGate, MongoReader, MongoWriter } from "@powerloom/mongo";

// The run's vault's Local Mongo: its usable connections (the vault's switch on, the connection's own on, a name no Read
// Azure Mongo account shares), the reader that serves them, the writer that changes them and the gate that checks a
// connection's host on every use.
export interface LocalMongoAccess {
  reader: MongoReader;
  writer: MongoWriter;
  gate: LocalMongoHostGate;
  connections: LocalMongoConnectionSettings[];
}
