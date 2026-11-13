namespace PowerLoom.Persistence;

// What became of a mail the mail sync saw (`mail_message.status`).
public static class MailStatuses
{
    // Over the size cap: not fetched, never handled (the sync logs a note).
    public const string Skipped = "skipped";

    // The link job or the events failed; the next sync tries the mail again, up to MaxAttempts.
    public const string Pending = "pending";

    public const string Handled = "handled";

    // Failed MaxAttempts times: given up, the error says why.
    public const string Failed = "failed";

    public const int MaxAttempts = 3;
}
