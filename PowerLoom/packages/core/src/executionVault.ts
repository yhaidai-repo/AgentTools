import { flowExecution, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";

// The vault an execution belongs to, whichever vault is picked; null for an execution that does not exist.
export async function executionVaultOf(db: PowerLoomDb, id: string): Promise<string | null> {
  const [row] = await db.select({ vault: flowExecution.vault }).from(flowExecution).where(eq(flowExecution.id, id)).limit(1);

  return row?.vault ?? null;
}
