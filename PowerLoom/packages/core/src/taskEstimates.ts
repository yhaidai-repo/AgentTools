import { taskEstimate, type PowerLoomDb } from "@powerloom/db";
import { desc, eq } from "drizzle-orm";

type TaskEstimateRow = typeof taskEstimate.$inferSelect;

// A task without a PBI shows its latest estimate, from any agent, as a PBI does (PowerLoom Flow without Azure DevOps).
export async function latestTaskEstimate(db: PowerLoomDb, taskId: string): Promise<TaskEstimateRow | null> {
  const [row] = await db.select().from(taskEstimate).where(eq(taskEstimate.taskId, taskId)).orderBy(desc(taskEstimate.createdAt), desc(taskEstimate.id)).limit(1);

  return row ?? null;
}
