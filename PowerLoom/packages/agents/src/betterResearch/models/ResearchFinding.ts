import type { Evidence } from "@powerloom/core";

// One fact a research run found, with the sources that show it.
export interface ResearchFinding {
  fact: string;
  evidence: Evidence[];
  certainty: "verified" | "inferred";
}
