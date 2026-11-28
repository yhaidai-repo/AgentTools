namespace PowerLoom.MailIntegration.Features.Replies.Models;

// Whether the reply went out; `Detail` says to whom, or why not.
public sealed record SentMailReply(bool Ok, string Detail);
