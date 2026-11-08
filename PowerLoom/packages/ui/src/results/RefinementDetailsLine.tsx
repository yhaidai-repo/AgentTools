import Link from "next/link";
import { MarkdownInline } from "../components/MarkdownInline";
import type { RefinementDetailsView } from "../models/RefinementDetailsView";
import type { TaskHrefs } from "../models/TaskHrefs";

// Better Refinement's verdict at a glance: its status, what still blocks the PBI (each with the task resolving it) and
// the test data it lacks; the refinement note has the rest. Earlier refinements have no details and show nothing.
export function RefinementDetailsLine({ adoId, details, hrefs }: { adoId: number; details: RefinementDetailsView | null; hrefs: Pick<TaskHrefs, "task"> }) {
  if (!details) {
    return null;
  }

  const missing = details.testData.applicable ? details.testData.missing.length : 0;

  return (
    <p className="muted">
      {details.status} · {details.affectedAreas.length} affected area(s) · {missing > 0 ? `${missing} test data item(s) missing` : "test data complete or not needed"}
      {details.blockers.map((blocker) => (
        <span key={`${blocker.resolvedBy}-${blocker.what}`}>
          {" · blocked: "}<MarkdownInline text={blocker.what} /> (<Link href={hrefs.task({ id: blocker.resolvedBy, pbiId: adoId })}>{blocker.resolvedBy}</Link>)
        </span>
      ))}
    </p>
  );
}
