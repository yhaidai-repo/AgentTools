namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// What an approval came to. The record stays written when the reply fails: ReplyError says why it didn't go out.
public sealed record ApprovedReport(string? RecordRef, bool Replied, string? ReplyError);
