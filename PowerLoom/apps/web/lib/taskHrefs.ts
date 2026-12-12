import type { SettingPageTarget } from "@powerloom/core";
import type { TaskHrefs } from "@powerloom/ui";
import { configUrl } from "./configUrl";
import { flowExecutionUrl } from "./flowUrl";
import { attachmentPath, itemPath } from "./items";
import { obsidianDocsLink, obsidianLink } from "./obsidian";
import { latestResultPath, resultPath } from "./resultLinks";
import { runHrefs } from "./runHrefs";

// Where the shared task and result views link to in the web app (the Flow app has its own): a task under its PBI, or
// on the Tasks page when it has none.
export const taskHrefs: TaskHrefs = {
  ...runHrefs,
  pbiResult: (adoId, kind) => latestResultPath(kind, adoId),
  execution: flowExecutionUrl,
  attachment: attachmentPath,
  result: resultPath,
  review: (prId, commentId) => `/reviews/${prId}#${commentId}`,
  note: obsidianLink,
  doc: (vault, path) => obsidianDocsLink(path, vault),
  guideDownload: (itemId) => `/guides/${encodeURIComponent(itemId)}/download`,
  guideImage: (itemId, name) => `/guides/${encodeURIComponent(itemId)}/images/${name}`,
  settingPage: settingPagePath,
  crumbs: crumbsOf,
};

const CONFIG_PAGES: Record<string, string> = { "vault-repos": "/repos", "config-agents": "/agents", "config-ai": "/ai", "config-data": "/data", "config-integrations": "/integrations", "config-sync": "/sync" };

// The agent's Config → Options and the PBI's panels are pages of this app; the other settings are the Configuration app's.
function settingPagePath(target: SettingPageTarget): string {
  if (target.page === "agent-config") {
    return `/agents/${encodeURIComponent(target.agentId ?? "")}/config#options`;
  }

  if (target.page.startsWith("pbi-")) {
    return `/pbis/${target.adoId}?tab=agents#${target.page.slice("pbi-".length)}`;
  }

  return `${configUrl()}${CONFIG_PAGES[target.page]}`;
}

// Back to the PBI (and the Backlog at its row), or to Tasks for an item without a PBI.
function crumbsOf(item: { id: string; pbiId: number | null }) {
  if (item.pbiId === null) {
    return [{ label: "Tasks", href: "/tasks" }, { label: item.id }];
  }

  return [{ label: "Backlog", href: `/pbis?focus=${item.pbiId}` }, { label: `PBI-${item.pbiId}`, href: `/pbis/${item.pbiId}` }, { label: item.id }];
}
