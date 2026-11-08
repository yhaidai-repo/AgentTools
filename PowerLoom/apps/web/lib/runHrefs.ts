import type { RunHrefs } from "@powerloom/ui";
import { itemPath } from "./items";

// Where the shared run views link to in the web app (the Flow app has its own).
export const runHrefs: RunHrefs = {
  run: (runId) => `/agents/runs/${runId}`,
  task: itemPath,
  pbi: (adoId) => `/pbis/${adoId}`,
};
