import type { TaskOutsideFlow } from "@/models/TaskOutsideFlow";
import { BlockFold } from "./BlockFold";
import { OutsideTaskRow } from "./OutsideTaskRow";

// The tasks no flow touched, after the executions: open while one waits on you, else folded to its header line.
export function OutsideFlowBlock({ tasks }: { tasks: TaskOutsideFlow[] }) {
  const waitsOnYou = tasks.some((task) => task.bucket === "you");

  return (
    <BlockFold defaultOpen={waitsOnYou} waitsOnYou={waitsOnYou} header={<span className="task-block-flow">Not in a flow</span>} foldedNote={`${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`} aside={null}>
      {tasks.map((task) => <OutsideTaskRow key={task.id} task={task} />)}
    </BlockFold>
  );
}
