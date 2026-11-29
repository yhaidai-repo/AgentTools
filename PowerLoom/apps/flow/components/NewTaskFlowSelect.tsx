"use client";

import { useRouter } from "next/navigation";
import { Field } from "@powerloom/ui";
import { newTaskUrl } from "@/lib/newTask";

// The flow the task runs in, or none, shown above the task form. Picking one opens the page for it.
export function NewTaskFlowSelect({ flowId, flows }: { flowId: string; flows: { id: string; name: string }[] }) {
  const router = useRouter();

  return (
    <Field label="Flow">
      <select value={flowId} onChange={(event) => router.push(newTaskUrl(event.target.value))}>
        <option value="">No flow</option>
        {flows.map((flow) => <option key={flow.id} value={flow.id}>{flow.name}</option>)}
      </select>
    </Field>
  );
}
