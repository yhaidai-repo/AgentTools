namespace PowerLoom.MailIntegration.Settings;

// A vault's mail sync (plan AD): the OAuth apps, the connected mailboxes and the link job. One value in PowerLoom's `config` table (key `mail`); the sync's
// own bookkeeping is MailboxState's, so a save from the page never overwrites it. The schedule and the cap per run are the vault's import
// settings (ImportSettings: the same switch and cron as the meetings import).
public sealed class MailSettings
{
    public MailOAuthClients OAuth { get; set; } = new();

    public List<MailboxConnection> Mailboxes { get; set; } = [];

    public List<PendingAuthorisation> Pending { get; set; } = [];

    // Null only in a value stored before the vault had one; MailSettingsStore fills it in everything it reads.
    public LinkJob? LinkJob { get; set; }
}
