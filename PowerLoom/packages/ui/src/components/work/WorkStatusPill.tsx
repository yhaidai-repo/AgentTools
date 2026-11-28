import Link from "next/link";
import type { WorkStatus } from "../../models/WorkStatus";

// Where a work item stands, the same pill on every header: a dot and the words in their tone, linked when there is a
// place to act.
export function WorkStatusPill({ status }: { status: WorkStatus }) {
  const pill = <span className={`work-status ${status.tone}`} title={status.title}>{upperFirst(status.label)}</span>;

  return status.href ? <Link href={status.href}>{pill}</Link> : pill;
}

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
