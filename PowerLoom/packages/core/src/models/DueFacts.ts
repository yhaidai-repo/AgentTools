import type { ProjectRegisterRecord } from "./ProjectRegisterRecord";

// The facts due for a re-check, capped: `totalDue` counts all of them, so the reader knows how many wait for a later call.
export interface DueFacts {
  facts: ProjectRegisterRecord[];
  totalDue: number;
}
