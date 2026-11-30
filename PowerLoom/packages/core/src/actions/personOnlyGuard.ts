import { localItem } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { ActionContext } from "../models/ActionContext";

const PERSON = "human";
const BUILD_APPROVAL = /^build of unpushed/i;

/** Why a caller may not close this item, or null: the task that approves building an unpushed branch on this PC (an access request of kind localStack for a "build of unpushed" resource) is
 *  closed by a person on the web page (the actor "human"), never by a chat or MCP assistant, whatever it was told. */
export async function personOnlyRefusal(context: ActionContext, itemId: string): Promise<string | null> {
  if (context.actor === PERSON) {
    return null;
  }

  const [item] = await context.db.select({ data: localItem.data }).from(localItem).where(eq(localItem.id, itemId));
  const data = item?.data as ItemData | null;

  return buildApprovalRefusal(data, itemId) ?? factProposalRefusal(data, itemId) ?? workerApprovalRefusal(data, itemId) ?? workerHandOffRefusal(data, itemId) ?? actionApprovalRefusal(data, itemId) ?? mailReplyProposalRefusal(data, itemId);
}

interface ItemData {
  accessRequest?: { kind?: string; resource?: string };
  fact?: unknown;
  workerApproval?: unknown;
  workerHandOff?: unknown;
  actionApproval?: unknown;
  mailReplyProposal?: unknown;
}

function buildApprovalRefusal(data: ItemData | null, itemId: string): string | null {
  const request = data?.accessRequest;

  return request?.kind === "localStack" && BUILD_APPROVAL.test(request.resource?.trim() ?? "") ? `${itemId} approves building an unpushed branch on this PC: only a person can close it, on the web page.` : null;
}

/** A proposal for a fact, known issue or open question (data.fact) is answered, rejected or dismissed by a person on its page; a chat records what the user confirmed with register_add. */
function factProposalRefusal(data: ItemData | null, itemId: string): string | null {
  return data?.fact ? `${itemId} is a proposal for the user: only a person can answer it, on its page. Add the record with register_add after the user's yes in this chat.` : null;
}

/** A flow's question whether its entry may call a worker (data.workerApproval) is a person's own decision: an agent's approval would be its own permission. */
function workerApprovalRefusal(data: ItemData | null, itemId: string): string | null {
  return data?.workerApproval ? `${itemId} approves what a flow's agent may do: only a person can answer or dismiss it, on its page.` : null;
}

/** A worker's hand-off to the next node of a flow (data.workerHandOff) is approved by its flow's Coordinator or by a person on its page, never by a chat: a chat that approved it would start the next agent itself. */
function workerHandOffRefusal(data: ItemData | null, itemId: string): string | null {
  return data?.workerHandOff ? `${itemId} approves a worker's hand-off to the next agent of a flow: only a person can answer or dismiss it, on its page.` : null;
}

/** Whether an action that needs a person's yes may run (data.actionApproval) is answered by a person: whoever asked can't give it themselves. */
function actionApprovalRefusal(data: ItemData | null, itemId: string): string | null {
  return data?.actionApproval ? `${itemId} approves a call of an action that needs a person's yes: only a person can answer or dismiss it, on its page.` : null;
}

/** A proposed mail reply (data.mailReplyProposal) is sent or dropped by a person on its page: whoever wrote the reply can't send it for them. */
function mailReplyProposalRefusal(data: ItemData | null, itemId: string): string | null {
  return data?.mailReplyProposal ? `${itemId} proposes a mail reply to the user: only a person can send or close it, on its page.` : null;
}
