import type { RunHrefs } from "@powerloom/ui";
import { pbiUrl, runUrl, taskUrl } from "./webUrl";

// Where the shared run views link to from Flow: runs on Flow's own pages; tasks and PBIs still open the web app.
export const runHrefs: RunHrefs = {
  run: runUrl,
  task: (task) => taskUrl(task.id, task.pbiId),
  pbi: pbiUrl,
};
