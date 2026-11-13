namespace PowerLoom.MailIntegration.Settings;

// What the sync knows about one mailbox: the provider's cursor (Gmail history id, Graph delta link, IMAP "UIDVALIDITY:last UID") and the
// identity it belongs to, and how the last run went. Null `Cursor` = not synced yet (the first run takes the mailbox's position now).
public sealed class MailboxState
{
    public string? Cursor { get; set; }

    // The mailbox's SyncIdentity when the cursor was taken.
    public string? Identity { get; set; }

    // When the last run that read the mailbox began (a provider that lost its cursor re-lists from here).
    public DateTime? SyncedUntil { get; set; }

    public DateTime? LastRunAt { get; set; }

    public string? LastError { get; set; }

    // Mails handled by the last run, and how many of its mails failed.
    public int LastHandled { get; set; }

    public int LastFailed { get; set; }
}
