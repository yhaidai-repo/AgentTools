import type { ToolCallOutcomes } from "./ToolCallOutcomes";
import type { ToolHints } from "./ToolHints";
import type { ToolParameter } from "./ToolParameter";

/** One tool on the Tools tab: what gives it, who has it, its parameters and its calls in the period. */
export interface ToolCatalogRow extends ToolCallOutcomes {
  name: string;
  summary: string;
  source: string;
  /** The access log kind of its calls; null for a tool PowerLoom defines. */
  kind: string | null;
  /** The agents (and "chat") whose Config grants it; for a tool only offered (a vault's own action), whose latest run or session had it. */
  holders: string[];
  /** Null while only offers recorded before parameters were have it. */
  parameters: ToolParameter[] | null;
  /** Null while unknown: the tool has no annotations, or only offers recorded before them have it. */
  annotations: ToolHints | null;
}
