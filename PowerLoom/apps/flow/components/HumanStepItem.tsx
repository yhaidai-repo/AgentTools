import { inlineItemOf } from "@/lib/inlineItem";
import type { HumanBlockStep } from "@/models/HumanBlockStep";
import { HumanStepRow } from "./HumanStepRow";

// A person's item in an execution's list: the row, with what opens under it when it waits on you.
export async function HumanStepItem({ step }: { step: HumanBlockStep }) {
  return <HumanStepRow step={step} panel={step.bucket === "you" ? await inlineItemOf(step.taskId) : null} />;
}
