import { TimeAgo } from "@powerloom/ui";
import { stepTone } from "@/lib/stepLooks";
import type { HumanBlockStep } from "@/models/HumanBlockStep";
import { StatusBadge } from "./StatusBadge";
import { StepTaskLink } from "./StepTaskLink";
import { StepTaskTitle } from "./StepTaskTitle";

// A person's task between agent steps: its id and what it asks, whose it is, its status and its last change.
export function HumanStepRow({ step }: { step: HumanBlockStep }) {
  const waitsForYou = step.bucket === "you";

  return (
    <div className={`task-step human${waitsForYou ? " waits" : ""}`}>
      <span className="step-mark" aria-hidden="true">•</span>
      <StepTaskLink taskId={step.taskId} className="step-human">Human task</StepTaskLink>
      <span className="step-facts">
        <StepTaskTitle taskId={step.taskId} title={step.title} />
        <span className="for-who">{waitsForYou ? "for you" : "yours"}</span>
      </span>
      {waitsForYou ? <StatusBadge tone="waits" label="waits for you" /> : <StatusBadge tone={stepTone(step.status)} label={step.status} />}
      <span className="step-time"><TimeAgo date={step.updatedAt} /></span>
    </div>
  );
}
