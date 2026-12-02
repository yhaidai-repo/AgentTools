namespace PowerLoom.MailIntegration.Features.Replies.Models;

// A mail a reply also answers, claimed with the reply's own mail: the stored mail and its task.
public sealed record AnsweredMail(long MailId, string TaskId);
