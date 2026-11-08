import { obsidianDocsLink, obsidianLink } from "@powerloom/core";
import type { TaskHrefs } from "@powerloom/ui";
import { runHrefs } from "./runHrefs";
import { executionUrl, webUrl } from "./webUrl";

// Where the shared task and result views link to from Flow: tasks, runs and executions on Flow's own pages (a task of a
// PBI opens here too); PBIs, files, full result pages and reviews still open the web app.
export const taskHrefs: TaskHrefs = {
  ...runHrefs,
  pbiResult: (adoId, kind) => `${webUrl()}/results/${kind}/PBI-${adoId}`,
  execution: executionUrl,
  attachment: (item, attachmentId) => `${webUrl()}${item.pbiId === null ? `/tasks/${encodeURIComponent(item.id)}/attachments/${attachmentId}` : `/pbis/${item.pbiId}/attachments/${attachmentId}`}`,
  result: (version) => `${webUrl()}/results/${version.kind}/${encodeURIComponent(version.id)}`,
  review: (prId, commentId) => `${webUrl()}/reviews/${prId}#${commentId}`,
  note: obsidianLink,
  doc: (vault, path) => obsidianDocsLink(path, vault),
  guideDownload: (itemId) => `${webUrl()}/guides/${encodeURIComponent(itemId)}/download`,
  guideImage: (itemId, name) => `${webUrl()}/guides/${encodeURIComponent(itemId)}/images/${name}`,
  crumbs: (task) => [{ label: "Tasks", href: "/tasks" }, { label: task.id }],
};
