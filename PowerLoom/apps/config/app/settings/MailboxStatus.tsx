import { TimeAgo } from "@powerloom/ui";
import type { MailboxValues } from "@/lib/mailSettings";

// How a mailbox's last sync went: not connected, the error it ended with, or when it was read and how many mails it gave up on.
export function MailboxStatus({ mailbox, className }: { mailbox: MailboxValues; className?: string }) {
  if (!mailbox.isConnected) {
    return <span className={`${className ?? ""} text-warn`}>Not connected</span>;
  }

  if (mailbox.lastError) {
    return <span className={`${className ?? ""} text-warn`} title={mailbox.lastError}>{mailbox.lastError}</span>;
  }

  return (
    <span className={className}>
      {mailbox.lastRunAt ? <>synced <TimeAgo date={mailbox.lastRunAt} /></> : "not synced yet"}
      {mailbox.parked > 0 && <span className="text-warn"> · {mailbox.parked} parked</span>}
    </span>
  );
}
