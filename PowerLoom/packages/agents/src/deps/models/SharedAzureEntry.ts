import type { AzureToolServer } from "@powerloom/azure";

// One vault's shared server: the start options it was started with (compared as text) and its first start, so a
// caller that arrives while it is still starting waits for the same one. The server keeps its tool list after its
// process stops.
export interface SharedAzureEntry {
  key: string;
  server: Promise<AzureToolServer>;
}
