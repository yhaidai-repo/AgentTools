// Gmail mailboxes sign in with the vault's Google account client (user decision 2026-11-29), so this block has no client fields: when the Google
// account has no client yet, a line says to set it up there first (its card is on this page).
export function GmailClientNote({ hasGoogleClient }: { hasGoogleClient: boolean }) {
  if (hasGoogleClient) {
    return null;
  }

  return (
    <div className="settings-body">
      <p className="hint text-warn">Set up the <a href="#google-account">Google account</a> first: Gmail mailboxes sign in with its OAuth client.</p>
    </div>
  );
}
