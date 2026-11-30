import Link from "next/link";
import { upperFirst } from "../../lib/format";
import type { WorkStatus } from "../../models/WorkStatus";

// Where a work item stands, the same pill on every header: a dot and the words in their tone, linked when there is a
// place to act.
export function WorkStatusPill({ status }: { status: WorkStatus }) {
  const pill = <span className={`work-status ${status.tone}`} title={status.title}>{upperFirst(status.label)}</span>;

  return status.href ? <Link href={status.href}>{pill}</Link> : pill;
}
