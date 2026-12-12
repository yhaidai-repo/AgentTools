import type { ReadAzureSettings } from "@powerloom/core";
import { AZURE_ACCESS_INTEGRATION, READ_COSMOS_INTEGRATION } from "../azure/azureIntegrations";
import { AZURE_ACCESS_NAMESPACES, COSMOS_NAMESPACE } from "../azure/azureTools";

/** The Azure MCP namespaces the vault serves and `integrationOn` says the agent has switched on. */
export function azureNamespacesOf(settings: ReadAzureSettings, integrationOn: (integration: string) => boolean): string[] {
  const accessOn = settings.enabledKinds.azureAccess === true && integrationOn(AZURE_ACCESS_INTEGRATION);
  const cosmosOn = settings.enabledKinds.cosmos === true && integrationOn(READ_COSMOS_INTEGRATION);

  return [...(accessOn ? AZURE_ACCESS_NAMESPACES : []), ...(cosmosOn ? [COSMOS_NAMESPACE] : [])];
}
