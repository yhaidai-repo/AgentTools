namespace PowerLoom.MailIntegration.Features.Connection.Models;

// The answer of a mailbox test: it signed in and opened its folder, or why not.
public sealed record MailboxCheck(bool Ok, string Message);
