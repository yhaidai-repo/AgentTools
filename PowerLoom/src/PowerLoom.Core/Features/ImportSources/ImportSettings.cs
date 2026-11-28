namespace PowerLoom.Features.ImportSources;

public sealed class ImportSettings
{
    // How often the connected mailboxes (the mail sync) are read.
    public string Cron { get; set; } = "*/5 * * * *";

    // Mails handled per mailbox and run; the rest wait for the next run.
    public int MaxItemsPerRun { get; set; } = 50;
}
