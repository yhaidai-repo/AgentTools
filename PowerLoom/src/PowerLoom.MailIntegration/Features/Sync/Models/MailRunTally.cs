namespace PowerLoom.MailIntegration.Features.Sync.Models;

// What a mailbox's run has done so far. It is kept outside the run's result so that a run cut off by its deadline still reports the mails it
// handled, and the link jobs that already ran get their hand-out steps.
public sealed class MailRunTally
{
    public int Handled { get; private set; }

    public int Failed { get; private set; }

    public int LinkJobs { get; private set; }

    public void Add(MailHandleResult result)
    {
        Handled += result.Ok ? 1 : 0;
        Failed += result.Ok ? 0 : 1;
        LinkJobs += result.LinkJobRan ? 1 : 0;
    }
}
