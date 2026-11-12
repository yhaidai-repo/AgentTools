import Link from "next/link";
import { newPbiUrl, newTaskUrl } from "@/lib/newTask";

// New item's first choice (plan AB): a task or a PBI. A task keeps the flow picked for it.
export function NewItemChoice({ isPbi, flowId }: { isPbi: boolean; flowId: string }) {
  return (
    <div className="pill-switch" role="group" aria-label="New item">
      <Link href={newTaskUrl(flowId)} className={isPbi ? undefined : "on"}>Task</Link>
      <Link href={newPbiUrl(flowId)} className={isPbi ? "on" : undefined}>PBI</Link>
    </div>
  );
}
