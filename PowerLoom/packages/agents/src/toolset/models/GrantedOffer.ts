import type { OfferedTool } from "@powerloom/core";

/** The tools one grant gave when its switch was on alone, or null for the tools every agent has. */
export interface GrantedOffer {
  grant: string | null;
  tools: OfferedTool[];
}
