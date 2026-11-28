namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// What a reply send came to: ReplyError says why it didn't go out.
public sealed record SentReportReply(bool Replied, string? ReplyError);
