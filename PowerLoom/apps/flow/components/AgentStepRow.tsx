import type { CSSProperties } from "react";
import { LocalText, TimeAgo } from "@powerloom/ui";
import { stepTone } from "@/lib/stepLooks";
import type { AgentBlockStep } from "@/models/AgentBlockStep";
import { StatusBadge } from "./StatusBadge";
import { StepRuns } from "./StepRuns";
import { StepTaskLink } from "./StepTaskLink";
import { StepTaskTitle } from "./StepTaskTitle";

// An agent step: its number, the agent in its canvas colour, its task, its runs, its status and its last change.
export function AgentStepRow({ step }: { step: AgentBlockStep }) {
  return (
    <div className="task-step" style={{ "--c": step.color } as CSSProperties}>
      <span className="step-mark">{step.number}</span>
      <StepTaskLink taskId={step.isTaskDeleted ? null : step.taskId} className="step-agent">{step.agentLabel}</StepTaskLink>
      <span className="step-facts">
        <StepTaskTitle taskId={step.taskId} title={step.taskTitle} isDeleted={step.isTaskDeleted} />
        <StepRuns runs={step.runs} />
      </span>
      <StatusBadge tone={stepTone(step.status)} label={step.status} />
      <span className="step-time">{step.updatedAt && <TimeAgo date={step.updatedAt} />}</span>
      {step.heldReasons.length > 0 && <span className="step-held"><LocalText text={step.heldReasons.join("; ")} /></span>}
    </div>
  );
}
