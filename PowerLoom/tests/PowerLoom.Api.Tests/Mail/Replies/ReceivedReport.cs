namespace PowerLoom.Api.Tests.Mail.Replies;

// Problem report mails a New mail flow turned into tasks: a task and an execution per mail, and the mailbox they were stored in.
internal sealed record ReceivedReport(IReadOnlyList<string> TaskIds, IReadOnlyList<string> ExecutionIds, string MailboxId);
