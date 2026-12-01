// One mail from the admin address, as the apps' corner card shows it. `inboxKind` ("gmail", "microsoft365" or "other") says which web
// mail the Open inbox link goes to; `internetMessageId` is the mail's Message-ID header, empty when it has none.
export interface AdminMailNotice {
  id: number;
  sender: string;
  subject: string;
  receivedAt: string;
  inboxKind: string;
  internetMessageId: string;
}
