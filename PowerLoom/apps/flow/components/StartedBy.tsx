import type { ExecutionView } from "@/lib/views";

// What started an execution: a sync event ("New bug 12345") or nothing but a person.
export function StartedBy({ view }: { view: Pick<ExecutionView, "startedBy"> }) {
  return <span>Started by: {view.startedBy ?? "by hand"}</span>;
}
