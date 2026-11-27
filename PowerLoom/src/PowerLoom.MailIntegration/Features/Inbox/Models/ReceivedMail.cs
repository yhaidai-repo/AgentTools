namespace PowerLoom.MailIntegration.Features.Inbox.Models;

// The facts of a report mail that its row keeps, read from the stored copy of the mail (the From header's address as the sender).
public sealed record ReceivedMail(string MessageId, string Sender, string Subject, DateTime ReceivedAt);
