import type { AzureResourceKind, ReadAzureSettings } from "@powerloom/core";

// Which Configuration page shows each Azure kind (user decision 2026-11-29): the databases agents read sit with the other
// data on Data; the Azure sign-in with Azure access, and Service Bus, stay on Integrations.
export const INTEGRATION_AZURE_KINDS: readonly AzureResourceKind[] = ["azureAccess", "serviceBus"];

export const DATA_AZURE_KINDS: readonly AzureResourceKind[] = ["cosmos", "mongo"];

export function isAnyAzureKindOn(settings: ReadAzureSettings, kinds: readonly AzureResourceKind[]): boolean {
  return kinds.some((kind) => settings.enabledKinds[kind] === true);
}
