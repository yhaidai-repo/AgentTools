import type { PlanMode } from "@powerloom/db";
import { MarkdownInline } from "./MarkdownInline";

// The GSD mode planning chose, read-only; plans and builds saved before modes have none and show nothing.
export function ModeLine({ mode }: { mode?: PlanMode }) {
  if (!mode) {
    return null;
  }

  return <p><strong>Mode:</strong> {mode.level}, <MarkdownInline text={mode.reason} />{mode.raisedFrom ? ` (raised from ${mode.raisedFrom})` : ""}</p>;
}
