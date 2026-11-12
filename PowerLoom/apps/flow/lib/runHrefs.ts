import type { RunHrefs } from "@powerloom/ui";
import { pbiUrl, runUrl, taskUrl } from "./webUrl";

// Where the shared run views link to from Flow: runs, tasks and PBIs on Flow's own pages.
export const runHrefs: RunHrefs = {
  run: runUrl,
  task: (task) => taskUrl(task.id),
  pbi: pbiUrl,
};
