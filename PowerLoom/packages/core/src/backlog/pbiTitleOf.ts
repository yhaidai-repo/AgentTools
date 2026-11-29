import { workItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq } from "drizzle-orm";

// The title of one PBI of the vault by its id; empty when the vault has none.
export async function pbiTitleOf(db: PowerLoomDb, vault: string, adoId: number): Promise<string> {
  const [row] = await db.select({ title: workItem.title }).from(workItem).where(and(eq(workItem.vault, vault), eq(workItem.adoId, adoId)));

  return row?.title ?? "";
}
