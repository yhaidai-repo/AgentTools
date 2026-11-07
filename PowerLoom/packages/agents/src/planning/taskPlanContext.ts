import { attachmentsBlock, itemsBlock, loadTaskTreeInputs } from "@powerloom/core";
import type { PowerLoomDb, localItem } from "@powerloom/db";
import type { UserTaskData } from "../tasks/models/UserTaskData";

type ItemRow = typeof localItem.$inferSelect;

// Planning's context for work without a PBI: the root task's description and criteria, the files it and its tasks have, and
// the questions and tasks its agents already created, so a run after answered questions plans from the answers.
export async function taskPlanContext(db: PowerLoomDb, task: ItemRow, root: ItemRow): Promise<string> {
  const inputs = await loadTaskTreeInputs(db, root.id);

  return [
    `Plan the implementation of this task (task ${task.id}).`,
    rootTaskBlock(root),
    attachmentsBlock(inputs.attachments),
    itemsBlock(inputs.items, "task"),
  ].join("\n\n");
}

function rootTaskBlock(root: ItemRow): string {
  const doneWhen = (root.data as UserTaskData | null)?.doneWhen;

  return [
    "<task>",
    `Id: ${root.id}`,
    `Title: ${root.title}`,
    `Description: ${root.body ?? "-"}`,
    ...(doneWhen ? [`Acceptance criteria: ${doneWhen}`] : []),
    "</task>",
  ].join("\n");
}
