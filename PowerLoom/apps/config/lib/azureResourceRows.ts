import type { ReadAzureSettings } from "@powerloom/core";
import type { AzureResourceRow } from "@/models/AzureResourceRow";

// What a page shows per Azure account.
export function azureResourceRows(settings: ReadAzureSettings): AzureResourceRow[] {
  return settings.resources.map((resource) => ({ name: resource.name, kind: resource.kind, display: resource.display, enabled: resource.enabled }));
}
