import type { ToolHints } from "./ToolHints";
import type { ToolParameter } from "./ToolParameter";

/** A tool a run or a chat session was given: its name, its description's first sentence, and what gave it (a grant's label, "Every agent", "PowerLoom commands", …). */
export interface OfferedTool {
  name: string;
  summary: string;
  source: string;
  /** Left out by offers recorded before parameters were. */
  parameters?: ToolParameter[];
  /** The definition's annotations; left out when it has none (unknown) and by offers recorded before them. */
  annotations?: ToolHints;
}
