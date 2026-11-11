import type { ExecutionView } from "@/lib/views";
import { LinkedExecutions } from "./LinkedExecutions";

// What started an execution: a sync event ("New bug 12345"), the execution it started over ("Start over of FX-1", linked) or nothing but a person.
export function StartedBy({ view }: { view: Pick<ExecutionView, "startedBy"> }) {
  return <span>Started by: <LinkedExecutions text={view.startedBy ?? "by hand"} /></span>;
}
