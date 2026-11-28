import type { MailReplyRequest } from "./MailReplyRequest";
import type { Outcome } from "./Outcome";
import type { ProposedMailReply } from "./ProposedMailReply";
import type { SentMailReply } from "./SentMailReply";

export interface MailReplyPort {
  // Mails the reply to the sender of the task's mail, from the mailbox that received it; a mail takes one reply.
  sendMailReply(request: MailReplyRequest): Promise<Outcome<SentMailReply>>;
  // Asks the user to edit and send that reply, in place of an earlier proposal still open.
  proposeMailReply(request: MailReplyRequest): Promise<Outcome<ProposedMailReply>>;
}
