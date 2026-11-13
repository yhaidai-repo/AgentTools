namespace PowerLoom.Features.ImportSources;

public sealed class ImportSettings
{
    // How often the connected mailboxes (the mail sync) and the meetings inbox are read.
    public string Cron { get; set; } = "*/5 * * * *";

    // Items handled per run: mails per mailbox for the mail sync, files for the meetings import; the rest wait for the next run.
    public int MaxItemsPerRun { get; set; } = 50;
}
