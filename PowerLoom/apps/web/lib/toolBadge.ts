import type { ToolHints } from "@powerloom/core";
import type { ToolBadge } from "@/models/ToolBadge";

/** "deletes" for a destructive tool, else "writes" for one its definition says isn't read-only; none for a read-only
 *  tool or one whose annotations are unknown (none recorded). */
export function toolBadgeOf(annotations: ToolHints | null): ToolBadge | null {
  if (annotations?.destructive === true) {
    return "deletes";
  }

  return annotations?.readOnly === false ? "writes" : null;
}
