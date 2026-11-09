import type { TaskOutsideFlow } from "@/models/TaskOutsideFlow";
import { OutsideTaskRow } from "./OutsideTaskRow";

// A task no flow touched, on a line of its own in the Tasks page's list; only one that waits on you gets the amber edge.
export function OutsideTaskBlock({ task }: { task: TaskOutsideFlow }) {
  return (
    <section className={`task-block${task.bucket === "you" ? " waits" : ""}`}>
      <OutsideTaskRow task={task} />
    </section>
  );
}
