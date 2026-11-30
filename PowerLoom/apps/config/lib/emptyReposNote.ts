import type { VaultIntegrations } from "@powerloom/core";

const ADO_NOTE = "Azure DevOps ones are listed by the PBI sync, once it is on";

const GITHUB_NOTE = "GitHub ones are fetched hourly, or with Fetch repos now on Integrations";

// What the Repositories list says while it is empty: only the sources the vault has, and only what they really do.
export function emptyReposNote(integrations: VaultIntegrations): string {
  if (!integrations.ado && !integrations.github) {
    return "No repositories yet: add a local repo above, or connect Azure DevOps or GitHub on Integrations.";
  }

  const sources = [...(integrations.ado ? [ADO_NOTE] : []), ...(integrations.github ? [GITHUB_NOTE] : [])];

  return `No repositories yet: add a local repo above; ${sources.join("; ")}.`;
}
