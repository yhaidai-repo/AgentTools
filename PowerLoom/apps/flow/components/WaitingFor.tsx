import Link from "next/link";
import { executionStatusBadge } from "@/lib/executionStatus";
import type { ExecutionView } from "@/lib/views";
import { taskUrl } from "@/lib/webUrl";
import { GateMarker } from "./GateMarker";

/** The item an execution waits on, in its card's header: the person marker and "<id> <title>" linked to it; nothing while it waits for no one. */
export function WaitingFor({ view }: { view: Pick<ExecutionView, "status" | "attention" | "waitingTitle"> }) {
  const id = view.attention.waitingForItemId;

  if (id === null || executionStatusBadge(view).tone !== "waits") {
    return null;
  }

  return (
    <span className="execution-card-waiting">
      <GateMarker reviewId={id} />
      <Link href={taskUrl(id)} title={`Waiting for you: ${id}`}>{view.waitingTitle ? `${id} ${view.waitingTitle}` : id}</Link>
    </span>
  );
}
