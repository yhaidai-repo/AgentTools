namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// Who a report's reply goes to, and the mail it threads under.
public sealed record ReplyTarget(string Sender, string Subject, string MessageId);
