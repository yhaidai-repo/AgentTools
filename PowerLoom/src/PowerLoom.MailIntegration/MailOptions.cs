namespace PowerLoom.MailIntegration;

public sealed class MailOptions
{
    public const string Section = "Mail";

    // The address the browser reaches PowerLoom's API at (https://powerloom.example.com, or http://localhost:8080): the OAuth redirect
    // URI of a Microsoft 365 sign-in is this plus /api/mail/oauth/callback, and must be registered in the Entra app exactly like that. Only
    // this setting decides it: a sign-in request can't name another address. Gmail signs in with the Google account's Desktop client and
    // returns to Configuration's own page, so it needs none.
    public string PublicBaseUrl { get; set; } = "";

    // Mails older than this are forgotten by the ledger (and their stored copies dropped).
    public int RetentionDays { get; set; } = 30;

    // A mail over this size is not fetched (the sync logs a note and sets it aside), and no response is read past it.
    public int MaxMessageMegabytes { get; set; } = 25;

    // One mailbox's run is cancelled after this long, so a slow or hostile server can't hold the mail queue.
    public int RunDeadlineSeconds { get; set; } = 300;

    // One mail's handling (fetch, events, link job) is cancelled after this long and counts as a failed attempt, so a mail that hangs is
    // parked after MailStatuses.MaxAttempts runs instead of stalling the mailbox.
    public int MailTimeoutSeconds { get; set; } = 60;

    public long MaxMessageBytes => MaxMessageMegabytes * 1024L * 1024L;

    public TimeSpan MailTimeout => TimeSpan.FromSeconds(MailTimeoutSeconds);

    public TimeSpan RunDeadline => TimeSpan.FromSeconds(RunDeadlineSeconds);
}
