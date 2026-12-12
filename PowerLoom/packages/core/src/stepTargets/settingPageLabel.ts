import type { SettingPageTarget } from "../models/SettingPageTarget";

const PAGE_NAMES: Record<SettingPageTarget["page"], string> = {
  "agent-config": "Config → Options",
  "pbi-repos": "Repos",
  "pbi-skills": "Skills",
  "pbi-branch": "Work branch",
  "vault-repos": "Configuration → Repos",
  "config-agents": "Configuration → Agents",
  "config-ai": "Configuration → AI",
  "config-data": "Configuration → Data",
  "config-integrations": "Configuration → Integrations",
  "config-sync": "Configuration → Sync",
};

// The page's name for a link or a summary, with its owner in front where the page belongs to an agent or a PBI.
export function settingPageLabel(target: SettingPageTarget): string {
  const owner = ownerOf(target);

  return owner ? `${owner} ${PAGE_NAMES[target.page]}` : PAGE_NAMES[target.page];
}

function ownerOf(target: SettingPageTarget): string | null {
  if (target.page === "agent-config") {
    return target.agentId ?? null;
  }

  return target.adoId === undefined ? null : `PBI-${target.adoId}`;
}
