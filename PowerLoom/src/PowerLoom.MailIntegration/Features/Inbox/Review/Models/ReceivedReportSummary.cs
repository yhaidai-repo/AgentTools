namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// A row of the received reports list. A refused mail has no report, so its title is the mail's subject.
public sealed record ReceivedReportSummary(Guid Id, string Reference, string Sender, string Title, string Status, DateTime ReceivedAt);
