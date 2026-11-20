import { localItem } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { CommandContext } from "../models/CommandContext";

const PERSON = "human";
const BUILD_APPROVAL = /^build of unpushed/i;

/** Why a caller may not close this item, or null: the task that approves building an unpushed branch on this PC (an access request of kind localStack for a "build of unpushed" resource) is
 *  closed by a person on the web page (the actor "human"), never by a chat or MCP assistant, whatever it was told. */
export async function buildApprovalRefusal(context: CommandContext, itemId: string): Promise<string | null> {
  if (context.actor === PERSON) {
    return null;
  }

  const [item] = await context.db.select({ data: localItem.data }).from(localItem).where(eq(localItem.id, itemId));
  const request = (item?.data as { accessRequest?: { kind?: string; resource?: string } } | null)?.accessRequest;

  return request?.kind === "localStack" && BUILD_APPROVAL.test(request.resource?.trim() ?? "") ? `${itemId} approves building an unpushed branch on this PC: only a person can close it, on the web page.` : null;
}
