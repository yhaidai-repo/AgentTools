import Link from "next/link";
import type { CSSProperties, MouseEvent } from "react";
import { taskUrl } from "@/lib/webUrl";

// The amber person marker on a connection, at the line's middle: the work past it waits for you to approve or answer a
// person's task, which the marker opens.
export function GateMarker({ reviewId, style }: { reviewId: string; style: CSSProperties }) {
  const label = `Waits for you: ${reviewId}`;

  return <Link href={taskUrl(reviewId)} className="exec-gate" style={style} title={label} aria-label={label} onClick={keepFromCard} />;
}

function keepFromCard(event: MouseEvent) {
  event.stopPropagation();
}
