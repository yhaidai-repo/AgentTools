import { localItem, refinement, type PowerLoomDb, type workItem } from "@powerloom/db";
import { and, asc, desc, eq } from "drizzle-orm";
import { buildPbiMessage } from "../refinement/pbiMessage";
import type { WorkTarget } from "../work/models/WorkTarget";
import { refinementBlock } from "../research/researchMessage";
import { resultBlock } from "../research/researchResultBlock";
import { userRequestBlock } from "../tasks/userTasks";
import { taskPlanContext } from "./taskPlanContext";

type ItemRow = typeof localItem.$inferSelect;
type PbiRow = typeof workItem.$inferSelect;

// What planning starts from: the PBI, its refinement and every research result, or for a task its description, files
// and questions. The same text is the first message's part and .planning/PBI.md, the file GSD's new-project reads.
export async function buildPlanContext(db: PowerLoomDb, vaultRoot: string, task: ItemRow, target: WorkTarget): Promise<string> {
  return target.kind === "pbi" ? pbiPlanContext(db, vaultRoot, task, target.pbi) : taskPlanContext(db, task, target.root);
}

async function pbiPlanContext(db: PowerLoomDb, vaultRoot: string, task: ItemRow, pbiRow: PbiRow): Promise<string> {
  const [latest] = await db.select().from(refinement).where(eq(refinement.pbiId, pbiRow.adoId)).orderBy(desc(refinement.version)).limit(1);
  const pbi = (await buildPbiMessage(db, vaultRoot, pbiRow)).replace(/^Refine this PBI\.\n\n/, "");

  return [
    `Plan the implementation of this PBI (task ${task.id}).`,
    userRequestBlock(task, pbiRow.acceptanceCriteriaMd),
    pbi,
    latest ? refinementBlock(latest) : "<refinement>none</refinement>",
    await researchBlock(db, pbiRow.adoId),
  ].filter(Boolean).join("\n\n");
}

async function researchBlock(db: PowerLoomDb, adoId: number): Promise<string> {
  const tasks = await db.select().from(localItem).where(and(eq(localItem.pbiId, adoId), eq(localItem.kind, "research"))).orderBy(asc(localItem.id));
  const results = await db
    .select()
    .from(localItem)
    .where(and(eq(localItem.pbiId, adoId), eq(localItem.kind, "research-result"), eq(localItem.status, "final")))
    .orderBy(asc(localItem.id));

  if (results.length === 0) {
    return "<research>none</research>";
  }

  return ["<research>", ...results.map((result) => resultBlock(result, tasks.find((task) => task.id === result.parentId))), "</research>"].join("\n");
}
