import { obsidianDocsLink, obsidianLink } from "@powerloom/core";
import type { TaskHrefs } from "@powerloom/ui";
import { runHrefs } from "./runHrefs";
import { mentionHrefs } from "./mentionHrefs";
import { executionUrl, managementHref, webUrl } from "./webUrl";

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
  crumbs: (task) => [{ label: "Tasks", href: "/tasks" }, { label: task.id }],
};
