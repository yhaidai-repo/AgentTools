"use client";

import type { AdminMailNotice } from "@powerloom/core";
import { inboxUrl } from "../lib/inboxLink";
import { ExternalLink } from "./ExternalLink";
import { TimeAgo } from "./TimeAgo";
import { useAdminMailWatch } from "./useAdminMailWatch";

interface AdminMailPopupProps {
  /** The vault the app shows; its mails from the admin address are the ones listed. */
  vault: string | null;
  /** Server action behind Dismiss. */
  dismissNotification: (id: number) => Promise<void>;
}

// A mail from the admin address as a card in the Update popup's corner (user request 2026-12-01), under it when both show: the latest
// mail's sender, subject and age, "+N" for the ones behind it, Dismiss and Open inbox. Each app gives its own server action and serves /api/notifications.
export function AdminMailPopup({ vault, dismissNotification }: AdminMailPopupProps) {
  const { latest, more, dismiss } = useAdminMailWatch(vault, dismissNotification);

  return latest ? <AdminMailCard notice={latest} more={more} onDismiss={dismiss} /> : null;
}

export function AdminMailCard({ notice, more, onDismiss }: { notice: AdminMailNotice; more: number; onDismiss: () => void }) {
  const inbox = inboxUrl(notice);

  return (
    <aside className="update-popup tone-accent" role="status" aria-live="polite">
      <div className="update-head">
        <h2 className="update-title"><span className="update-dot" aria-hidden="true" />{notice.sender}</h2>
      </div>
      <div className="update-body">
        <p className="update-mail-subject">{notice.subject}</p>
        <p><TimeAgo date={notice.receivedAt} /></p>
      </div>
      <div className="update-foot">
        {more > 0 ? <span className="update-more">+{more}</span> : null}
        <button type="button" className="secondary" onClick={onDismiss}>Dismiss</button>
        {inbox ? <ExternalLink className="button" href={inbox}>Open inbox</ExternalLink> : null}
      </div>
    </aside>
  );
}
