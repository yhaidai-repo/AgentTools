namespace PowerLoom.Api.Tests.Mail.Replies;

// A mail New mail flows turned into tasks: one task per matching flow, where the mail is stored, and its Message-Id header.
internal sealed record ReceivedMailTask(IReadOnlyList<string> TaskIds, IReadOnlyList<string> FlowIds, string MailboxId, string MessageId, string MessageIdHeader)
{
    public string TaskId => TaskIds[0];
}
