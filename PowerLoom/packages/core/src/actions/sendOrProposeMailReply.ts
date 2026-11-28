import type { ActionContext } from "../models/ActionContext";
import type { MailReplyRequest } from "../models/MailReplyRequest";
import type { Outcome } from "../models/Outcome";
import { runConfigOf } from "../runConfig";
import { mapOutcome } from "./mapOutcome";

// A run whose approval is ask never sends: it proposes, and PowerLoom sends once the user sends the proposal.
export async function sendOrProposeMailReply(context: ActionContext, request: MailReplyRequest): Promise<Outcome<{ text: string }>> {
  const asks = context.run !== undefined && runConfigOf(context.run.task.data).approval === "ask";

  return asks ? propose(context, request) : send(context, request);
}

async function send(context: ActionContext, request: MailReplyRequest): Promise<Outcome<{ text: string }>> {
  const sent = await context.powerloom.sendMailReply(request);

  if (!sent.ok) {
    return sent;
  }

  return sent.value.ok
    ? { ok: true, value: { text: `The reply was sent. ${sent.value.detail}` } }
    : { ok: false, error: `The reply wasn't sent: ${sent.value.detail}` };
}

async function propose(context: ActionContext, request: MailReplyRequest): Promise<Outcome<{ text: string }>> {
  return mapOutcome(await context.powerloom.proposeMailReply(request), ({ itemId }) => ({ text: `Nothing was sent: the user got the task ${itemId} to edit and send the reply. Carry on without waiting for it.` }));
}
