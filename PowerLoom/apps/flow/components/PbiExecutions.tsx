import Link from "next/link";
import { TimeAgo } from "@powerloom/ui";
import { executionUrl } from "@/lib/webUrl";
import type { PbiExecution } from "@/models/PbiExecution";
import { StatusBadge } from "./StatusBadge";

// The executions that ran for the PBI or one of its tasks, newest first, in the PBI page's row style.
export function PbiExecutions({ executions }: { executions: readonly PbiExecution[] }) {
  if (executions.length === 0) {
    return <p className="empty">None yet.</p>;
  }

  return (
    <div className="item-rows">
      {executions.map((execution) => (
        <div key={execution.id} className="item-row">
          <Link href={executionUrl(execution.id)} className="id">{execution.id}</Link>
          <span className="item-title">{execution.flowName}</span>
          <StatusBadge tone={execution.badge.tone} label={execution.badge.label} title={execution.badge.title} />
          <span className="item-state"><TimeAgo date={execution.startedAt} /></span>
        </div>
      ))}
    </div>
  );
}
