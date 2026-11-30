// Gmail mailboxes sign in with the Google block's client (user decision 2026-11-29): until it is set up (above), no Gmail mailbox can be added.
export function GmailClientNote({ hasGoogleClient }: { hasGoogleClient: boolean }) {
  if (hasGoogleClient) {
    return null;
  }

  return (
    <div className="settings-body">
      <p className="hint text-warn">Set up the client first: Gmail mailboxes sign in with it.</p>
    </div>
  );
}
