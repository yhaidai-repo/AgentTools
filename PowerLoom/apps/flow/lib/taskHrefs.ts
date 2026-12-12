import { obsidianDocsLink, obsidianLink, type SettingPageTarget } from "@powerloom/core";
import type { TaskHrefs } from "@powerloom/ui";
import { configUrl } from "./configUrl";
import { runHrefs } from "./runHrefs";
import { mentionHrefs } from "./mentionHrefs";
import { executionUrl, managementHref, pbiUrl, webUrl } from "./webUrl";

// Where the shared task and result views link to from Flow: tasks, runs and executions on Flow's own pages (a task of a
// PBI opens here too); files, full result pages and reviews still open the web app.
export const taskHrefs: TaskHrefs = {
  ...runHrefs,
  pbiResult: (adoId, kind) => mentionHrefs(webUrl()).pbiResult(adoId, kind),
  execution: executionUrl,
  attachment: (item, attachmentId) => managementHref(item.pbiId === null ? `/tasks/${encodeURIComponent(item.id)}/attachments/${attachmentId}` : `/pbis/${item.pbiId}/attachments/${attachmentId}`),
  result: (version) => managementHref(`/results/${version.kind}/${encodeURIComponent(version.id)}`),
  review: (prId, commentId) => managementHref(`/reviews/${prId}#${commentId}`),
  note: obsidianLink,
  doc: (vault, path) => obsidianDocsLink(path, vault),
  guideDownload: (itemId) => managementHref(`/guides/${encodeURIComponent(itemId)}/download`),
  guideImage: (itemId, name) => managementHref(`/guides/${encodeURIComponent(itemId)}/images/${name}`),
  settingPage: settingPageHref,
  crumbs: (task) => [{ label: "Tasks", href: "/tasks" }, { label: task.id }],
};

const CONFIG_PAGES: Record<string, string> = { "vault-repos": "/repos", "config-agents": "/agents", "config-ai": "/ai", "config-data": "/data", "config-integrations": "/integrations", "config-sync": "/sync" };

// An agent's Config → Options is a page of the web app; the PBI's panels are Flow's own; the other settings are the Configuration app's.
function settingPageHref(target: SettingPageTarget): string {
  if (target.page === "agent-config") {
    return managementHref(`/agents/${encodeURIComponent(target.agentId ?? "")}/config#options`);
  }

  if (target.page.startsWith("pbi-")) {
    return `${pbiUrl(target.adoId ?? 0)}?tab=agents#${target.page.slice("pbi-".length)}`;
  }

  return `${configUrl()}${CONFIG_PAGES[target.page]}`;
}
