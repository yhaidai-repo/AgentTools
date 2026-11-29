"use client";

import { useRouter } from "next/navigation";
import { Field } from "@powerloom/ui";
import { newTaskUrl } from "@/lib/newTask";

// The flow the task runs in, or none: the second panel of the task form, under the Item pills, so it is there as soon as Task
// is chosen and moves nothing. Picking one opens the page for it.
export function NewTaskFlowSelect({ flowId, flows }: { flowId: string; flows: { id: string; name: string }[] }) {
  const router = useRouter();

  return (
    <div className="panel new-pbi-side">
      <Field label="Flow">
        <select value={flowId} onChange={(event) => router.push(newTaskUrl(event.target.value))}>
          <option value="">No flow</option>
          {flows.map((flow) => <option key={flow.id} value={flow.id}>{flow.name}</option>)}
        </select>
      </Field>
    </div>
  );
}
