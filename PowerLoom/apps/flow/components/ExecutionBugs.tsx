import Link from "next/link";
import type { BugView } from "@/lib/views";

// The bugs the tasks of an execution found: the flow handles them through its calls, so no trigger fired for them.
export function ExecutionBugs({ bugs }: { bugs: readonly BugView[] }) {
  return (
    <p className="exec-facts">
      <span>Bugs found:</span>
      {bugs.map((bug) => <Link key={bug.adoId} href={bug.url}>PBI-{bug.adoId} {bug.title}</Link>)}
    </p>
  );
}
