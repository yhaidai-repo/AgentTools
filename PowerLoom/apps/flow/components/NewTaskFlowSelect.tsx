"use client";

import { useRouter } from "next/navigation";
import { Field } from "@powerloom/ui";
import { newPbiUrl, newTaskUrl } from "@/lib/newTask";

// New task's first choice: the flow the task runs in, or none. Picking one opens the page for it, under the New item
// choice it is shown on.
export function NewTaskFlowSelect({ flowId, flows, item }: { flowId: string; flows: { id: string; name: string }[]; item: "task" | "pbi" }) {
  const router = useRouter();
  const urlOf = item === "pbi" ? newPbiUrl : newTaskUrl;

  return (
    <Field label="Flow">
      <select value={flowId} onChange={(event) => router.push(urlOf(event.target.value))}>
        <option value="">No flow</option>
        {flows.map((flow) => <option key={flow.id} value={flow.id}>{flow.name}</option>)}
      </select>
    </Field>
  );
}
