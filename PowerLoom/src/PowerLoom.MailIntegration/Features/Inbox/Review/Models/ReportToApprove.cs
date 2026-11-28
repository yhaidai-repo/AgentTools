namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// What an approval needs of a report, with the status it had before the approval claimed it. `Vault` is the vault of the report's task,
// where its record goes (null when the task is gone).
public sealed record ReportToApprove(Guid Id, string Status, string Sender, string Subject, string MessageId, string? Vault, string? TaskId)
{
    // The `approving_at` this approval claimed the report with: its writes apply only while the report still carries it.
    public DateTime? ClaimedAt { get; init; }
}
