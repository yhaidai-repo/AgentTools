import { attachmentsBlock, itemsBlock, loadTaskTreeInputs } from "@powerloom/core";
import type { PowerLoomDb, localItem } from "@powerloom/db";

type ItemRow = typeof localItem.$inferSelect;

// Planning's context for work without a PBI: the root task's description (a task has no acceptance criteria), the files
// it and its tasks have, and the questions and tasks its agents already created, so a run after answered questions plans from the answers.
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
  return [
    "<task>",
    `Id: ${root.id}`,
    `Title: ${root.title}`,
    `Description: ${root.body ?? "-"}`,
    "</task>",
  ].join("\n");
}
