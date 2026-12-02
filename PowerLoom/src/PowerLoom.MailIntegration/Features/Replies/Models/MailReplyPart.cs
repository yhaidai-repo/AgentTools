namespace PowerLoom.MailIntegration.Features.Replies.Models;

// One run's draft in a reply that answers several mails of one problem report: the mail task it answers, its stored mail (`mail_message`;
// null in a part read from a proposal made before parts were kept) and the text. A mail has one part, whichever of its tasks wrote it last.
public sealed record MailReplyPart(string TaskId, long? MailId, string Text);
