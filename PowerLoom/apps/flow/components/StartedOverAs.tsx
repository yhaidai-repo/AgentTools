import type { ExecutionView } from "@/lib/views";
import { LinkedExecutions } from "./LinkedExecutions";

// On an execution that was started over: the one that replaced it, linked. Nothing otherwise.
export function StartedOverAs({ view }: { view: Pick<ExecutionView, "startedOverAs"> }) {
  return view.startedOverAs === null ? null : <span>Started over as <LinkedExecutions text={view.startedOverAs} /></span>;
}
