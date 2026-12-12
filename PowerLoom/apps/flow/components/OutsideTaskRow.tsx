import { itemStatusLabel } from "@powerloom/core/src/tasks/itemStatusLabel";
import { TimeAgo } from "@powerloom/ui";
import { stepTone } from "@/lib/stepLooks";
import type { TaskOutsideFlow } from "@/models/TaskOutsideFlow";
import { StatusBadge } from "./StatusBadge";
import { StepTaskLink } from "./StepTaskLink";
import { StepTaskTitle } from "./StepTaskTitle";

// A task no flow touched, laid out like a step row: its type, its id and title, its status and its last change.
export function OutsideTaskRow({ task }: { task: TaskOutsideFlow }) {
  const waitsForYou = task.bucket === "you";

  return (
    <div className={`task-step${waitsForYou ? " human waits" : ""}`}>
      <span className="step-mark" aria-hidden="true">•</span>
      <StepTaskLink taskId={task.id} className="step-kind">{task.kind}</StepTaskLink>
      <span className="step-facts"><StepTaskTitle taskId={task.id} title={task.title} /></span>
      {waitsForYou ? <StatusBadge tone="waits" label="waits for you" /> : <StatusBadge tone={stepTone(task.status)} label={itemStatusLabel(task)} />}
      <span className="step-time"><TimeAgo date={task.updatedAt} /></span>
    </div>
  );
}
