namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// The columns the list query reads.
public sealed record ReceivedReportListRow(Guid Id, string Sender, string Title, string Status, DateTime ReceivedAt);
