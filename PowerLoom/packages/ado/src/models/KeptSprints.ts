import type { AdoIteration } from "./AdoIteration";

// A team's dated sprints as Azure DevOps last gave them, and until when they are kept.
export interface KeptSprints {
  sprints: AdoIteration[];
  until: number;
}
