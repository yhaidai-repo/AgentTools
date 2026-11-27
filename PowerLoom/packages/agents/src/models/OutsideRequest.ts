import type { OutsideResource } from "@powerloom/core";
import type { OutsideToolResult } from "./OutsideToolResult";

// One call to make to an outside system: the tool's name, where it goes, the request as the log keeps it, and the call.
export interface OutsideRequest {
  tool: string;
  resource: OutsideResource;
  request: string;
  run: () => Promise<OutsideToolResult>;
}
