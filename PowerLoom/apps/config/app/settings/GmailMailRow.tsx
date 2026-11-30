import { gmailSummary, mailboxesOfKind } from "@/lib/mailKinds";
import type { MailValues } from "@/lib/mailSettings";

// Mail's one line for Gmail: its mailboxes live in the Google block.
export function GmailMailRow({ values }: { values: MailValues }) {
  const count = mailboxesOfKind(values.mailboxes, "gmail").length;

  return (
    <div className="settings-body">
      <p className="hint">{gmailSummary(count)} <a href="#google-account">Open the Google block</a></p>
    </div>
  );
}
