namespace PowerLoom.MailIntegration.Features.Sync.Models;

// How one mailbox's run went: the mails handled and failed, how many ran the link job, the cursor to keep, and the error that stopped it
// (listing or signing in failed, or the deadline passed). `Reset`: the run took a new position (first run, changed identity, lost cursor).
public sealed record MailboxRun(int Handled, int Failed, string? Cursor, string? Error, bool Reset = false, int LinkJobs = 0);
