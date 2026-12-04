import type { AgentDeps } from "../../models/AgentDeps";

// What a save of a run's cases collects while it posts them.
export interface SuiteSaving {
  deps: Pick<AgentDeps, "powerloomUrl" | "docsVaultName">;
  fetcher: typeof fetch;
  /** Each entry's case id (`CASE-nnn`) as the API answered, by report position. */
  ids: Map<number, string>;
  /** Why a case or result was not kept, by report position. */
  refused: Map<number, string>;
  problems: string[];
}
