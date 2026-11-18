import type { LocalMongoConnectionSettings } from "../models/LocalMongoConnectionSettings";
import type { LocalMongoSettings } from "../models/LocalMongoSettings";
import type { ReadAzureSettings } from "../models/ReadAzureSettings";

// The vault's Local Mongo connections an agent may use: the vault's switch on, the connection's own on, and a name that no
// Read Azure Mongo account uses (by its name or by the target agents pick it by). A name in both would let a tool call mean
// either server; the backend refuses to save one, and a pair that got there anyway is unusable on the Local Mongo side.
export function usableLocalMongoConnections(readAzure: ReadAzureSettings, local: LocalMongoSettings): LocalMongoConnectionSettings[] {
  if (!local.enabled) {
    return [];
  }

  const readNames = new Set(readAzure.resources.filter((resource) => resource.kind === "mongo").flatMap((resource) => [resource.name, resource.target]).map((name) => name.toLowerCase()));

  return local.connections.filter((connection) => connection.enabled && !readNames.has(connection.name.toLowerCase()));
}
