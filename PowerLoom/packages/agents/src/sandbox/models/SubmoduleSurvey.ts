import type { SubmoduleCopy } from "./SubmoduleCopy";

// The submodules a clone declares: those whose files can be copied from it, and the paths of those left empty (not initialised in the clone).
export interface SubmoduleSurvey {
  copies: SubmoduleCopy[];
  empty: string[];
}
