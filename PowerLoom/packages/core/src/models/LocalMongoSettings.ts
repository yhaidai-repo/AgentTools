import type { LocalMongoConnectionSettings } from "./LocalMongoConnectionSettings";

// A vault's Local Mongo: MongoDB servers on this PC that agents with the integration switched on may use, which must be
// on this PC (loopback) or in a container PowerLoom started, while the vault's switch is on. Its own connections, apart
// from Read Azure's Mongo accounts: one of those is never local, and a local one is never read as a remote account.
// Saved by PowerLoom's backend; read here.
export interface LocalMongoSettings {
  enabled: boolean;
  connections: LocalMongoConnectionSettings[];
}
