namespace PowerLoom.MailIntegration.Features.Replies.Models;

// A reply to the sender of the mail a task came from; `RunId` is the agent run that asks, if one does. Who asks travels in the actor
// header (MailReplyCallers).
public sealed record MailReplyRequest(string TaskId, string Text, long? RunId = null);
